import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';

import { RunStateStore } from '../src/runStateStore';
import { FactHistoryStore } from '../src/factHistoryStore';
import { PipelineOrchestrator } from '../src/orchestrator';
import { RepositoryScanner } from '../src/repositoryScanner';
import { StaticAnalyzer } from '../src/staticAnalyzer';
import { LLMFactExtractor } from '../src/llmFactExtractor';
import { FactValidator } from '../src/factValidator';
import { TemplateIngestionService } from '../src/templateIngestionService';
import { SectionMerger } from '../src/sectionMerger';
import { PublishIntegrityChecker } from '../src/publishIntegrityChecker';
import { HumanReviewGate } from '../src/humanReviewGate';
import { PrMergeResumeHandler } from '../src/prMergeResumeHandler';
import { ConfluencePublisher } from '../src/confluencePublisher';

// NOTE: full end-to-end dry run using in-memory/fake GitHub + Confluence
// clients (real Confluence API credentials are not yet provisioned — see
// impl-plan.md task 24 / architecture.md Open Items). RunStateStore and
// FactHistoryStore are real, file-backed SQLite so state/durability behavior
// is exercised genuinely; only the two external network clients are faked.
describe('End-to-end pipeline dry run (fakes substituting for live Confluence)', () => {
  let runStatePath: string;
  let factHistoryPath: string;
  let runStateStore: RunStateStore;
  let factHistoryStore: FactHistoryStore;

  beforeEach(() => {
    runStatePath = path.join(os.tmpdir(), `e2e-run-state-${Date.now()}-${Math.random()}.sqlite`);
    factHistoryPath = path.join(os.tmpdir(), `e2e-fact-history-${Date.now()}-${Math.random()}.sqlite`);
    runStateStore = new RunStateStore(runStatePath);
    factHistoryStore = new FactHistoryStore(factHistoryPath);
  });

  afterEach(() => {
    runStateStore.close();
    factHistoryStore.close();
    for (const base of [runStatePath, factHistoryPath]) {
      for (const suffix of ['', '-wal', '-shm']) {
        const file = base + suffix;
        if (fs.existsSync(file)) fs.unlinkSync(file);
      }
    }
  });

  it('runs ingestion through publish, detecting a regression and writing back verified facts', async () => {
    // Seed history with a fact from a "previous run" that will no longer be found.
    factHistoryStore.recordPublishedFacts('dependencies', { 'left-pad': '1.3.0' });

    const orchestrator = new PipelineOrchestrator(runStateStore);
    const runId = 'run-e2e-1';
    orchestrator.startRun(runId, { pageId: '999', owner: 'acme', repo: 'widgets' });

    // --- Repository Scanning + Static Analysis ---
    const fakeGitHubClient = {
      getRepositoryContents: jest.fn(async (_owner: string, _repo: string, filePath: string) => {
        if (filePath === '') {
          return [{ path: 'package.json', type: 'file' }];
        }
        return {
          path: 'package.json',
          type: 'file',
          content: Buffer.from(JSON.stringify({ dependencies: { lodash: '4.17.21' } })).toString('base64'),
        };
      }),
    };
    const scanner = new RepositoryScanner(fakeGitHubClient);
    const files = await scanner.scanRepository('acme', 'widgets');

    const staticAnalyzer = new StaticAnalyzer();
    const staticFacts = staticAnalyzer.analyzeDependencies(files);

    // --- LLM Extraction (agrees with static analyzer) ---
    const llmExtractor = new LLMFactExtractor({
      complete: jest.fn().mockResolvedValue(JSON.stringify(staticFacts)),
    });
    const llmFacts = await llmExtractor.extractDependencyFacts(files);

    // --- Fact Validation (merge + regression detection) ---
    const factValidator = new FactValidator(factHistoryStore);
    const classifiedFacts = factValidator.validate('dependencies', staticFacts, llmFacts);

    expect(classifiedFacts).toEqual(
      expect.arrayContaining([
        { name: 'lodash', version: '4.17.21', source: 'package.json', status: 'verified' },
        { name: 'left-pad', version: '1.3.0', source: 'fact-history', status: 'regression' },
      ]),
    );

    // --- Template Ingestion ---
    const fakeConfluenceClient = {
      getPage: jest.fn().mockResolvedValue({
        id: '999',
        title: 'Widgets Docs',
        version: 7,
        storageValue: '<h1>Overview</h1><p>Intro</p><h2>Dependencies</h2><p>placeholder</p>',
      }),
      updatePage: jest.fn().mockResolvedValue(undefined),
    };
    const templateIngestion = new TemplateIngestionService(fakeConfluenceClient);
    const sections = await templateIngestion.ingestTemplate('999');
    expect(sections.map((s) => s.id)).toEqual(['overview', 'dependencies']);

    // --- Section Merge + Integrity Check ---
    const merger = new SectionMerger();
    const mergedSections = merger.merge(sections, { dependencies: classifiedFacts });

    const integrityChecker = new PublishIntegrityChecker();
    const integrityResult = integrityChecker.check(mergedSections, { dependencies: classifiedFacts });
    expect(integrityResult).toEqual({ passed: true, violations: [] });

    // --- Human Review Gate ---
    orchestrator.transition(runId, 'pending_review');
    const createPullRequest = jest
      .fn()
      .mockResolvedValue({ url: 'https://github.com/acme/widgets/pull/1', number: 1 });
    const reviewGate = new HumanReviewGate({ createPullRequest });
    const pr = await reviewGate.openReviewPr('acme', 'widgets', runId, classifiedFacts);

    expect(pr.number).toBe(1);
    const draftBody = createPullRequest.mock.calls[0][0].body;
    expect(draftBody).toContain('### Additions');
    expect(draftBody).toContain('lodash');
    expect(draftBody).toContain('### Regressions');
    expect(draftBody).toContain('left-pad');
    expect(runStateStore.getRun(runId)?.status).toBe('pending_review');

    // --- PR merge resumes the run ---
    const resumeHandler = new PrMergeResumeHandler(orchestrator);
    const resumeResult = resumeHandler.handle({
      action: 'closed',
      pull_request: { merged: true, head: { ref: `doc-sync/${runId}` } },
    });
    expect(resumeResult).toEqual({ resumed: true, runId });
    expect(runStateStore.getRun(runId)?.status).toBe('in_progress');

    // --- Publish + write-back ---
    const publisher = new ConfluencePublisher(fakeConfluenceClient, factHistoryStore);
    const publishResult = await publisher.publish('999', mergedSections, { dependencies: classifiedFacts });

    expect(publishResult).toEqual({ published: true });
    expect(fakeConfluenceClient.updatePage).toHaveBeenCalledWith(
      '999',
      'Widgets Docs',
      expect.stringContaining('lodash'),
      8,
    );
    expect(factHistoryStore.getLastPublishedFacts('dependencies')?.facts).toEqual({ lodash: '4.17.21' });

    // --- Run completes ---
    const finalRun = orchestrator.transition(runId, 'completed');
    expect(finalRun.status).toBe('completed');
  });

  it('blocks publish when the integrity check fails (e.g., a Not Found marker lost during merge)', () => {
    const tamperedSections = [
      { id: 'dependencies', heading: 'Dependencies', contentXhtml: '<p>no facts rendered</p>', changed: true },
    ];
    const factsBySection = {
      dependencies: [
        { name: 'flask', version: 'NOT_FOUND', source: 'package.json, llm', status: 'not_found' as const },
      ],
    };

    const integrityChecker = new PublishIntegrityChecker();
    const result = integrityChecker.check(tamperedSections, factsBySection);

    expect(result.passed).toBe(false);
    expect(result.violations[0]).toContain('Not Found marker missing');
    // A real orchestrator would route this to Notifier and fail the run
    // instead of calling ConfluencePublisher.publish — asserting the gate
    // itself correctly refuses to pass is this test's scope.
  });
});
