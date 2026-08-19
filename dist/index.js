"use strict";
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __setModuleDefault = (this && this.__setModuleDefault) || (Object.create ? (function(o, v) {
    Object.defineProperty(o, "default", { enumerable: true, value: v });
}) : function(o, v) {
    o["default"] = v;
});
var __importStar = (this && this.__importStar) || function (mod) {
    if (mod && mod.__esModule) return mod;
    var result = {};
    if (mod != null) for (var k in mod) if (k !== "default" && Object.prototype.hasOwnProperty.call(mod, k)) __createBinding(result, mod, k);
    __setModuleDefault(result, mod);
    return result;
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.getAppName = getAppName;
exports.acquireProcessLock = acquireProcessLock;
exports.releaseProcessLock = releaseProcessLock;
exports.buildPipelineDependencies = buildPipelineDependencies;
exports.runPipeline = runPipeline;
exports.publishAfterApproval = publishAfterApproval;
const crypto_1 = require("crypto");
const fs = __importStar(require("fs"));
const dotenv = __importStar(require("dotenv"));
const config_1 = require("./config");
const githubClient_1 = require("./githubClient");
const confluenceClient_1 = require("./confluenceClient");
const runStateStore_1 = require("./runStateStore");
const factHistoryStore_1 = require("./factHistoryStore");
const repositoryScanner_1 = require("./repositoryScanner");
const staticAnalyzer_1 = require("./staticAnalyzer");
const factValidator_1 = require("./factValidator");
const templateIngestionService_1 = require("./templateIngestionService");
const sectionMerger_1 = require("./sectionMerger");
const publishIntegrityChecker_1 = require("./publishIntegrityChecker");
const humanReviewGate_1 = require("./humanReviewGate");
const orchestrator_1 = require("./orchestrator");
const notifier_1 = require("./notifier");
const confluencePublisher_1 = require("./confluencePublisher");
const webhookServer_1 = require("./webhookServer");
const prMergeResumeHandler_1 = require("./prMergeResumeHandler");
// Confirms the TS/Jest toolchain is wired up correctly.
function getAppName() {
    return 'sdlc-github-copilot';
}
const DEPENDENCIES_SECTION_ID = 'dependencies';
// Advisory file lock — prevents two concurrent pipeline instances from writing
// to the same SQLite stores simultaneously (architecture.md F-04).
function acquireProcessLock(lockPath) {
    try {
        const fd = fs.openSync(lockPath, 'wx');
        fs.closeSync(fd);
    }
    catch (err) {
        if (err.code === 'EEXIST') {
            throw new Error(`Another pipeline instance is already running (lock file: ${lockPath}). ` +
                'Remove the lock file if this is incorrect.');
        }
        throw err;
    }
}
function releaseProcessLock(lockPath) {
    try {
        fs.unlinkSync(lockPath);
    }
    catch { /* already gone */ }
}
// Constructs the real, network-backed clients and stores from config.
function buildPipelineDependencies(config) {
    return {
        githubClient: new githubClient_1.GitHubClient(config.githubToken),
        confluenceClient: new confluenceClient_1.ConfluenceClient(config.confluenceBaseUrl, config.confluenceToken, undefined, config.confluenceEmail),
        runStateStore: new runStateStore_1.RunStateStore(config.dbPath),
        factHistoryStore: new factHistoryStore_1.FactHistoryStore(config.factHistoryPath),
    };
}
// Composition root: scans the target repo, validates facts against the
// Confluence template, and opens a human review PR. Publishing to Confluence
// only happens once that PR is merged (via PrMergeResumeHandler, triggered by
// a GitHub webhook) — that trigger path isn't started here, since it requires
// a running webhook server (impl-plan.md tasks 8/18, still outstanding).
async function runPipeline(config, deps = buildPipelineDependencies(config)) {
    const { githubClient, confluenceClient, runStateStore, factHistoryStore } = deps;
    const notifier = new notifier_1.Notifier();
    const orchestrator = new orchestrator_1.PipelineOrchestrator(runStateStore);
    const runId = (0, crypto_1.randomUUID)();
    orchestrator.startRun(runId, {
        owner: config.targetRepoOwner,
        repo: config.targetRepoName,
        pageId: config.targetPageId,
    });
    const scanner = new repositoryScanner_1.RepositoryScanner(githubClient);
    const files = await scanner.scanRepository(config.targetRepoOwner, config.targetRepoName, config.targetBranch);
    const staticFacts = new staticAnalyzer_1.StaticAnalyzer().analyzeDependencies(files);
    const factValidator = new factValidator_1.FactValidator(factHistoryStore);
    // No LLM extractor is wired here: LLM_API_KEY is not yet provisioned (impl-plan.md task 15).
    const classifiedFacts = factValidator.validate(DEPENDENCIES_SECTION_ID, staticFacts, []);
    const factsBySection = { [DEPENDENCIES_SECTION_ID]: classifiedFacts };
    const templateIngestion = new templateIngestionService_1.TemplateIngestionService(confluenceClient);
    const sections = await templateIngestion.ingestTemplate(config.templatePageId);
    const currentSectionIds = sections.map((s) => s.id);
    // Detect template structure changes vs the last successful run (F-05).
    const lastCompleted = runStateStore.getLastCompletedRun();
    const previousSectionIds = lastCompleted?.data.templateSectionIds;
    const templateStructureChanged = previousSectionIds !== undefined &&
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
    const mergedSections = new sectionMerger_1.SectionMerger().merge(sections, factsBySection);
    const integrityResult = new publishIntegrityChecker_1.PublishIntegrityChecker().check(mergedSections, factsBySection);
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
    const reviewGate = new humanReviewGate_1.HumanReviewGate(githubClient);
    const reviewPr = await reviewGate.openReviewPr(config.targetRepoOwner, config.targetRepoName, runId, classifiedFacts, config.targetBranch);
    return { runId, reviewPr, integrityFailed: false };
}
// Called when a doc-sync review PR is merged. Loads the stored mergedSections
// and factsBySection from run state and publishes them to Confluence (task 18).
async function publishAfterApproval(runId, config, deps) {
    const { confluenceClient, runStateStore, factHistoryStore } = deps;
    const notifier = new notifier_1.Notifier();
    const orchestrator = new orchestrator_1.PipelineOrchestrator(runStateStore);
    const run = runStateStore.getRun(runId);
    if (!run) {
        console.error(`[publishAfterApproval] run ${runId} not found in state store`);
        return;
    }
    const mergedSections = run.data.mergedSections;
    const factsBySection = run.data.factsBySection;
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
        const publisher = new confluencePublisher_1.ConfluencePublisher(confluenceClient, factHistoryStore);
        await publisher.publish(config.targetPageId, mergedSections, factsBySection);
        orchestrator.transition(runId, 'completed', { ...run.data, publishedAt: new Date().toISOString() });
        console.log(`[publishAfterApproval] Run ${runId}: published to Confluence successfully`);
    }
    catch (error) {
        const kind = error instanceof confluencePublisher_1.ConfluencePublishError && error.kind === 'auth_error'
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
async function main() {
    dotenv.config();
    const config = (0, config_1.loadConfig)();
    const lockPath = config.dbPath + '.lock';
    acquireProcessLock(lockPath);
    const deps = buildPipelineDependencies(config);
    let webhookServer;
    try {
        const result = await runPipeline(config, deps);
        if (result.templateStructureChanged) {
            console.log(`Run ${result.runId}: Confluence template sections changed. Run paused for human review before proceeding.`);
        }
        else if (result.integrityFailed) {
            console.error(`Run ${result.runId} blocked by failed integrity check; see Notifier output above.`);
            process.exitCode = 1;
            return;
        }
        else {
            console.log(`Run ${result.runId}: opened review PR ${result.reviewPr?.url}`);
        }
        // Start webhook server to receive PR-merge events and trigger Confluence publish.
        if (config.webhookSecret) {
            const orchestrator = new orchestrator_1.PipelineOrchestrator(deps.runStateStore);
            const resumeHandler = new prMergeResumeHandler_1.PrMergeResumeHandler(orchestrator);
            webhookServer = new webhookServer_1.WebhookServer(config.webhookSecret, resumeHandler, (runId) => publishAfterApproval(runId, config, deps));
            const port = await webhookServer.start(config.webhookPort);
            console.log(`Webhook server listening on port ${port}. Merge the review PR to publish to Confluence.`);
            // Keep process alive — the webhook server's open handle does this automatically.
        }
        else {
            console.log('Publishing to Confluence will resume once that PR is merged.');
            console.log('(Set WEBHOOK_SECRET and WEBHOOK_PORT to enable automatic resume via webhook.)');
        }
    }
    catch (error) {
        releaseProcessLock(lockPath);
        deps.runStateStore.close();
        deps.factHistoryStore.close();
        throw error;
    }
    // Cleanup on graceful shutdown — lock and stores are closed when the server stops.
    const shutdown = async () => {
        console.log('Shutting down...');
        if (webhookServer)
            await webhookServer.stop();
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
//# sourceMappingURL=index.js.map