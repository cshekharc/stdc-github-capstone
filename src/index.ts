import { randomUUID } from 'crypto';
import * as fs from 'fs';
import * as dotenv from 'dotenv';

import { AppConfig, loadConfig } from './config';
import { GitHubClient } from './githubClient';
import { ConfluenceClient } from './confluenceClient';
import { RunStateStore } from './runStateStore';
import { FactHistoryStore } from './factHistoryStore';
import { RepositoryScanner } from './repositoryScanner';
import { StaticAnalyzer } from './staticAnalyzer';
import { ClassifiedFact, FactValidator } from './factValidator';
import { TemplateIngestionService } from './templateIngestionService';
import { SectionMerger } from './sectionMerger';
import { PublishIntegrityChecker } from './publishIntegrityChecker';
import { HumanReviewGate } from './humanReviewGate';
import { PipelineOrchestrator } from './orchestrator';
import { Notifier } from './notifier';
import { ConfluencePublisher, ConfluencePublishError } from './confluencePublisher';
import { MergedSection } from './sectionMerger';
import { WebhookServer } from './webhookServer';
import { PrMergeResumeHandler } from './prMergeResumeHandler';

// Confirms the TS/Jest toolchain is wired up correctly.
export function getAppName(): string {
  return 'sdlc-github-copilot';
}

const DEPENDENCIES_SECTION_ID = 'dependencies';

export interface PipelineRunResult {
  runId: string;
  reviewPr?: { url: string; number: number };
  integrityFailed: boolean;
  templateStructureChanged?: boolean;
}

export interface PipelineDependencies {
  githubClient: Pick<GitHubClient, 'getRepositoryContents' | 'createPullRequest'>;
  confluenceClient: Pick<ConfluenceClient, 'getPage' | 'updatePage'>;
  runStateStore: RunStateStore;
  factHistoryStore: FactHistoryStore;
}

// Advisory file lock — prevents two concurrent pipeline instances from writing
// to the same SQLite stores simultaneously (architecture.md F-04).
export function acquireProcessLock(lockPath: string): void {
  try {
    const fd = fs.openSync(lockPath, 'wx');
    fs.closeSync(fd);
  } catch (err: unknown) {
    if ((err as NodeJS.ErrnoException).code === 'EEXIST') {
      throw new Error(
        `Another pipeline instance is already running (lock file: ${lockPath}). ` +
        'Remove the lock file if this is incorrect.',
      );
    }
    throw err;
  }
}

export function releaseProcessLock(lockPath: string): void {
  try { fs.unlinkSync(lockPath); } catch { /* already gone */ }
}

// Constructs the real, network-backed clients and stores from config.
export function buildPipelineDependencies(config: AppConfig): PipelineDependencies {
  return {
    githubClient: new GitHubClient(config.githubToken),
    confluenceClient: new ConfluenceClient(config.confluenceBaseUrl, config.confluenceToken, undefined, config.confluenceEmail),
    runStateStore: new RunStateStore(config.dbPath),
    factHistoryStore: new FactHistoryStore(config.factHistoryPath),
  };
}

// Composition root: scans the target repo, validates facts against the
// Confluence template, and opens a human review PR. Publishing to Confluence
// only happens once that PR is merged (via PrMergeResumeHandler, triggered by
// a GitHub webhook) — that trigger path isn't started here, since it requires
// a running webhook server (impl-plan.md tasks 8/18, still outstanding).
export async function runPipeline(
  config: AppConfig,
  deps: PipelineDependencies = buildPipelineDependencies(config),
): Promise<PipelineRunResult> {
  const { githubClient, confluenceClient, runStateStore, factHistoryStore } = deps;
  const notifier = new Notifier();
  const orchestrator = new PipelineOrchestrator(runStateStore);

  const runId = randomUUID();
  orchestrator.startRun(runId, {
    owner: config.targetRepoOwner,
    repo: config.targetRepoName,
    pageId: config.targetPageId,
  });

  const scanner = new RepositoryScanner(githubClient);
  const files = await scanner.scanRepository(config.targetRepoOwner, config.targetRepoName, config.targetBranch);

  const staticFacts = new StaticAnalyzer().analyzeDependencies(files);
  const factValidator = new FactValidator(factHistoryStore);
  // No LLM extractor is wired here: LLM_API_KEY is not yet provisioned (impl-plan.md task 15).
  const classifiedFacts: ClassifiedFact[] = factValidator.validate(DEPENDENCIES_SECTION_ID, staticFacts, []);
  const factsBySection = { [DEPENDENCIES_SECTION_ID]: classifiedFacts };

  const templateIngestion = new TemplateIngestionService(confluenceClient);
  const sections = await templateIngestion.ingestTemplate(config.templatePageId);
  const currentSectionIds = sections.map((s) => s.id);

  // Detect template structure changes vs the last successful run (F-05).
  const lastCompleted = runStateStore.getLastCompletedRun();
  const previousSectionIds = lastCompleted?.data.templateSectionIds as string[] | undefined;
  const templateStructureChanged =
    previousSectionIds !== undefined &&
    (previousSectionIds.length !== currentSectionIds.length ||
      previousSectionIds.some((id, i) => id !== currentSectionIds[i]));

  if (templateStructureChanged) {
    orchestrator.transition(runId, 'pending_review', {
      templateSectionIds: currentSectionIds,
      previousSectionIds,
      templateStructureChanged: true,
    });
    return { runId, templateStructureChanged: true, integrityFailed: false };
  }

  const mergedSections = new SectionMerger().merge(sections, factsBySection);

  const integrityResult = new PublishIntegrityChecker().check(mergedSections, factsBySection);
  if (!integrityResult.passed) {
    await notifier.notify({
      severity: 'error',
      kind: 'integrity_check_failure',
      reason: integrityResult.violations.join('; '),
      runId,
    });
    orchestrator.transition(runId, 'failed');
    return { runId, integrityFailed: true };
  }

  orchestrator.transition(runId, 'pending_review', { mergedSections, factsBySection, templateSectionIds: currentSectionIds });

  const reviewGate = new HumanReviewGate(githubClient);
  const reviewPr = await reviewGate.openReviewPr(
    config.targetRepoOwner,
    config.targetRepoName,
    runId,
    classifiedFacts,
    config.targetBranch,
  );

  return { runId, reviewPr, integrityFailed: false };
}

// Called when a doc-sync review PR is merged. Loads the stored mergedSections
// and factsBySection from run state and publishes them to Confluence (task 18).
export async function publishAfterApproval(
  runId: string,
  config: AppConfig,
  deps: PipelineDependencies,
): Promise<void> {
  const { confluenceClient, runStateStore, factHistoryStore } = deps;
  const notifier = new Notifier();
  const orchestrator = new PipelineOrchestrator(runStateStore);

  const run = runStateStore.getRun(runId);
  if (!run) {
    console.error(`[publishAfterApproval] run ${runId} not found in state store`);
    return;
  }

  const mergedSections = run.data.mergedSections as MergedSection[] | undefined;
  const factsBySection = run.data.factsBySection as Record<string, ClassifiedFact[]> | undefined;

  if (!mergedSections || !factsBySection) {
    await notifier.notify({
      severity: 'error',
      kind: 'integrity_check_failure',
      reason: 'Run state missing mergedSections or factsBySection after PR merge',
      runId,
    });
    orchestrator.transition(runId, 'failed');
    return;
  }

  try {
    const publisher = new ConfluencePublisher(confluenceClient, factHistoryStore);
    await publisher.publish(config.targetPageId, mergedSections, factsBySection);
    orchestrator.transition(runId, 'completed', { ...run.data, publishedAt: new Date().toISOString() });
    console.log(`[publishAfterApproval] Run ${runId}: published to Confluence successfully`);
  } catch (error) {
    const kind =
      error instanceof ConfluencePublishError && error.kind === 'auth_error'
        ? 'auth_error'
        : 'rate_limit_exhausted';
    await notifier.notify({
      severity: 'error',
      kind,
      reason: error instanceof Error ? error.message : String(error),
      runId,
    });
    orchestrator.transition(runId, 'failed');
  }
}

/* istanbul ignore next -- exercised via manual/CLI invocation, not unit tests */
async function main(): Promise<void> {
  dotenv.config();
  const config = loadConfig();
  const lockPath = config.dbPath + '.lock';
  acquireProcessLock(lockPath);
  const deps = buildPipelineDependencies(config);
  let webhookServer: WebhookServer | undefined;

  try {
    const result = await runPipeline(config, deps);

    if (result.templateStructureChanged) {
      console.log(`Run ${result.runId}: Confluence template sections changed. Run paused for human review before proceeding.`);
    } else if (result.integrityFailed) {
      console.error(`Run ${result.runId} blocked by failed integrity check; see Notifier output above.`);
      process.exitCode = 1;
      return;
    } else {
      console.log(`Run ${result.runId}: opened review PR ${result.reviewPr?.url}`);
    }

    // Start webhook server to receive PR-merge events and trigger Confluence publish.
    if (config.webhookSecret) {
      const orchestrator = new PipelineOrchestrator(deps.runStateStore);
      const resumeHandler = new PrMergeResumeHandler(orchestrator);
      webhookServer = new WebhookServer(
        config.webhookSecret,
        resumeHandler,
        (runId) => publishAfterApproval(runId, config, deps),
      );
      const port = await webhookServer.start(config.webhookPort);
      console.log(`Webhook server listening on port ${port}. Merge the review PR to publish to Confluence.`);
      // Keep process alive — the webhook server's open handle does this automatically.
    } else {
      console.log('Publishing to Confluence will resume once that PR is merged.');
      console.log('(Set WEBHOOK_SECRET and WEBHOOK_PORT to enable automatic resume via webhook.)');
    }
  } catch (error) {
    releaseProcessLock(lockPath);
    deps.runStateStore.close();
    deps.factHistoryStore.close();
    throw error;
  }

  // Cleanup on graceful shutdown — lock and stores are closed when the server stops.
  const shutdown = async (): Promise<void> => {
    console.log('Shutting down...');
    if (webhookServer) await webhookServer.stop();
    releaseProcessLock(lockPath);
    deps.runStateStore.close();
    deps.factHistoryStore.close();
    process.exit(0);
  };

  process.once('SIGINT', () => { void shutdown(); });
  process.once('SIGTERM', () => { void shutdown(); });

  // If no webhook server, release resources immediately and exit.
  if (!webhookServer) {
    releaseProcessLock(lockPath);
    deps.runStateStore.close();
    deps.factHistoryStore.close();
  }
}

if (require.main === module) {
  main().catch((error) => {
    console.error('Pipeline run failed:', error);
    process.exitCode = 1;
  });
}
