import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';

import { getAppName, runPipeline, acquireProcessLock, releaseProcessLock, publishAfterApproval, PipelineDependencies } from '../src/index';
import { AppConfig } from '../src/config';
import { RunStateStore } from '../src/runStateStore';
import { FactHistoryStore } from '../src/factHistoryStore';

describe('project scaffolding', () => {
  it('compiles and runs a TypeScript module under Jest', () => {
    expect(getAppName()).toBe('sdlc-github-copilot');
  });
});

describe('acquireProcessLock / releaseProcessLock', () => {
  let lockPath: string;

  beforeEach(() => {
    lockPath = path.join(os.tmpdir(), `test-lock-${Date.now()}-${Math.random()}.lock`);
  });

  afterEach(() => {
    releaseProcessLock(lockPath);
  });

  it('creates the lock file on first acquire', () => {
    acquireProcessLock(lockPath);
    expect(fs.existsSync(lockPath)).toBe(true);
  });

  it('throws when the lock file already exists', () => {
    acquireProcessLock(lockPath);
    expect(() => acquireProcessLock(lockPath)).toThrow('Another pipeline instance is already running');
  });

  it('removes the lock file on release', () => {
    acquireProcessLock(lockPath);
    releaseProcessLock(lockPath);
    expect(fs.existsSync(lockPath)).toBe(false);
  });

  it('does not throw on release when lock file does not exist', () => {
    expect(() => releaseProcessLock(lockPath)).not.toThrow();
  });
});

describe('runPipeline', () => {
  let config: AppConfig;
  let deps: PipelineDependencies;
  let runStateStore: RunStateStore;
  let factHistoryStore: FactHistoryStore;
  let dbPath: string;
  let factHistoryPath: string;

  beforeEach(() => {
    dbPath = path.join(os.tmpdir(), `index-run-state-${Date.now()}-${Math.random()}.sqlite`);
    factHistoryPath = path.join(os.tmpdir(), `index-fact-history-${Date.now()}-${Math.random()}.sqlite`);
    runStateStore = new RunStateStore(dbPath);
    factHistoryStore = new FactHistoryStore(factHistoryPath);

    config = {
      githubToken: 'gh-token',
      confluenceToken: 'conf-token',
      confluenceBaseUrl: 'https://example.atlassian.net/wiki',
      targetRepoOwner: 'acme',
      targetRepoName: 'widgets',
      targetBranch: 'main',
      templatePageId: '999',
      targetPageId: '999',
      dbPath,
      factHistoryPath,
      webhookPort: 3000,
    };

    deps = {
      githubClient: {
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
        createPullRequest: jest
          .fn()
          .mockResolvedValue({ url: 'https://github.com/acme/widgets/pull/1', number: 1 }),
      },
      confluenceClient: {
        getPage: jest.fn().mockResolvedValue({
          id: '999',
          title: 'Widgets Docs',
          version: 7,
          storageValue: '<h1>Overview</h1><p>Intro</p><h2>Dependencies</h2><p>placeholder</p>',
        }),
        updatePage: jest.fn().mockResolvedValue(undefined),
      },
      runStateStore,
      factHistoryStore,
    };
  });

  afterEach(() => {
    runStateStore.close();
    factHistoryStore.close();
    for (const base of [dbPath, factHistoryPath]) {
      for (const suffix of ['', '-wal', '-shm']) {
        const file = base + suffix;
        if (fs.existsSync(file)) fs.unlinkSync(file);
      }
    }
  });

  it('pauses at pending_review when Confluence template sections changed since last completed run', async () => {
    // Seed a completed run whose template section IDs differ from the fake template
    runStateStore.createRun('old-run', 'in_progress');
    runStateStore.updateRunStatus('old-run', 'completed', { templateSectionIds: ['old-section'] });

    const result = await runPipeline(config, deps);

    expect(result.templateStructureChanged).toBe(true);
    expect(result.integrityFailed).toBe(false);
    expect(result.reviewPr).toBeUndefined();
    expect(runStateStore.getRun(result.runId)?.status).toBe('pending_review');
  });

  it('scans the repo, validates facts, and opens a review PR (fakes substituting for live GitHub/Confluence)', async () => {
    const result = await runPipeline(config, deps);

    expect(result.integrityFailed).toBe(false);
    expect(result.reviewPr).toEqual({ url: 'https://github.com/acme/widgets/pull/1', number: 1 });
    expect(deps.githubClient.createPullRequest).toHaveBeenCalledWith(
      expect.objectContaining({ owner: 'acme', repo: 'widgets', base: 'main' }),
    );
    expect(runStateStore.getRun(result.runId)?.status).toBe('pending_review');
  });
});

describe('publishAfterApproval', () => {
  let config: AppConfig;
  let deps: PipelineDependencies;
  let runStateStore: RunStateStore;
  let factHistoryStore: FactHistoryStore;
  let dbPath: string;
  let factHistoryPath: string;

  const fakeMergedSections = [{ id: 'dependencies', heading: 'Dependencies', contentXhtml: '<p>lodash 4.17.21</p>', changed: true }];
  const fakeFactsBySection = { dependencies: [{ name: 'lodash', version: '4.17.21', source: 'package.json', status: 'verified' as const }] };

  beforeEach(() => {
    dbPath = path.join(os.tmpdir(), `pub-run-state-${Date.now()}-${Math.random()}.sqlite`);
    factHistoryPath = path.join(os.tmpdir(), `pub-fact-hist-${Date.now()}-${Math.random()}.sqlite`);
    runStateStore = new RunStateStore(dbPath);
    factHistoryStore = new FactHistoryStore(factHistoryPath);

    config = {
      githubToken: 'gh-token',
      confluenceToken: 'conf-token',
      confluenceBaseUrl: 'https://example.atlassian.net/wiki',
      targetRepoOwner: 'acme',
      targetRepoName: 'widgets',
      targetBranch: 'main',
      templatePageId: '999',
      targetPageId: '888',
      dbPath,
      factHistoryPath,
      webhookPort: 3000,
    };

    deps = {
      githubClient: {
        getRepositoryContents: jest.fn(),
        createPullRequest: jest.fn(),
      },
      confluenceClient: {
        getPage: jest.fn().mockResolvedValue({ id: '888', title: 'Docs', version: 1, storageValue: '<p/>' }),
        updatePage: jest.fn().mockResolvedValue(undefined),
      },
      runStateStore,
      factHistoryStore,
    };
  });

  afterEach(() => {
    runStateStore.close();
    factHistoryStore.close();
    for (const base of [dbPath, factHistoryPath]) {
      for (const suffix of ['', '-wal', '-shm']) {
        const file = base + suffix;
        if (fs.existsSync(file)) fs.unlinkSync(file);
      }
    }
  });

  it('publishes to Confluence and transitions run to completed on happy path', async () => {
    const runId = 'run-pub-1';
    // Simulate the real flow: PrMergeResumeHandler already transitioned pending_review -> in_progress
    runStateStore.createRun(runId, 'in_progress', {
      mergedSections: fakeMergedSections,
      factsBySection: fakeFactsBySection,
    });

    await publishAfterApproval(runId, config, deps);

    expect(deps.confluenceClient.updatePage).toHaveBeenCalled();
    expect(runStateStore.getRun(runId)?.status).toBe('completed');
  });

  it('transitions run to failed and does not call updatePage when run not found', async () => {
    await publishAfterApproval('non-existent-run', config, deps);

    expect(deps.confluenceClient.updatePage).not.toHaveBeenCalled();
  });

  it('transitions run to failed when run data is missing mergedSections', async () => {
    const runId = 'run-pub-missing';
    runStateStore.createRun(runId, 'in_progress', {});

    await publishAfterApproval(runId, config, deps);

    expect(deps.confluenceClient.updatePage).not.toHaveBeenCalled();
    expect(runStateStore.getRun(runId)?.status).toBe('failed');
  });

  it('transitions run to failed when Confluence updatePage throws', async () => {
    const runId = 'run-pub-err';
    runStateStore.createRun(runId, 'in_progress', {
      mergedSections: fakeMergedSections,
      factsBySection: fakeFactsBySection,
    });
    (deps.confluenceClient.updatePage as jest.Mock).mockRejectedValue(new Error('network error'));

    await publishAfterApproval(runId, config, deps);

    expect(runStateStore.getRun(runId)?.status).toBe('failed');
  });
});
