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
exports.buildPipelineDependencies = buildPipelineDependencies;
exports.runPipeline = runPipeline;
const crypto_1 = require("crypto");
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
// Confirms the TS/Jest toolchain is wired up correctly.
function getAppName() {
    return 'sdlc-github-copilot';
}
const DEPENDENCIES_SECTION_ID = 'dependencies';
// Constructs the real, network-backed clients and stores from config.
function buildPipelineDependencies(config) {
    return {
        githubClient: new githubClient_1.GitHubClient(config.githubToken),
        confluenceClient: new confluenceClient_1.ConfluenceClient(config.confluenceBaseUrl, config.confluenceToken),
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
    orchestrator.transition(runId, 'pending_review', { mergedSections, factsBySection });
    const reviewGate = new humanReviewGate_1.HumanReviewGate(githubClient);
    const reviewPr = await reviewGate.openReviewPr(config.targetRepoOwner, config.targetRepoName, runId, classifiedFacts, config.targetBranch);
    return { runId, reviewPr, integrityFailed: false };
}
/* istanbul ignore next -- exercised via manual/CLI invocation, not unit tests */
async function main() {
    dotenv.config();
    const config = (0, config_1.loadConfig)();
    const deps = buildPipelineDependencies(config);
    try {
        const result = await runPipeline(config, deps);
        if (result.integrityFailed) {
            console.error(`Run ${result.runId} blocked by failed integrity check; see Notifier output above.`);
            process.exitCode = 1;
            return;
        }
        console.log(`Run ${result.runId}: opened review PR ${result.reviewPr?.url}`);
        console.log('Publishing to Confluence will resume once that PR is merged.');
    }
    finally {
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