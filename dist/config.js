"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.ConfigError = void 0;
exports.loadConfig = loadConfig;
class ConfigError extends Error {
    constructor(missingVars) {
        super(`Missing required environment variable(s): ${missingVars.join(', ')}`);
        this.name = 'ConfigError';
    }
}
exports.ConfigError = ConfigError;
const REQUIRED_ENV_VARS = [
    'GH_TOKEN',
    'CONFLUENCE_TOKEN',
    'CONFLUENCE_BASE_URL',
    'TARGET_REPO',
    'TEMPLATE_PAGE_ID',
    'TARGET_PAGE_ID',
];
function loadConfig(env = process.env) {
    const missing = REQUIRED_ENV_VARS.filter((key) => !env[key]?.trim());
    if (missing.length > 0) {
        throw new ConfigError(missing);
    }
    const { owner, repo } = parseTargetRepo(env.TARGET_REPO);
    return {
        githubToken: env.GH_TOKEN,
        confluenceToken: env.CONFLUENCE_TOKEN,
        confluenceEmail: env.CONFLUENCE_EMAIL?.trim() || undefined,
        confluenceBaseUrl: env.CONFLUENCE_BASE_URL.trim().replace(/\/+$/, ''),
        targetRepoOwner: owner,
        targetRepoName: repo,
        targetBranch: env.TARGET_BRANCH?.trim() || 'main',
        templatePageId: env.TEMPLATE_PAGE_ID.trim(),
        targetPageId: env.TARGET_PAGE_ID.trim(),
        dbPath: env.DB_PATH?.trim() || './data/runs.sqlite',
        factHistoryPath: env.FACT_HISTORY_PATH?.trim() || './data/fact-history.sqlite',
        webhookSecret: env.WEBHOOK_SECRET?.trim() || undefined,
        webhookPort: parseInt(env.WEBHOOK_PORT?.trim() || '3000', 10),
    };
}
// Accepts "owner/repo", a full GitHub URL, or either with a trailing ".git".
function parseTargetRepo(raw) {
    const cleaned = raw
        .trim()
        .replace(/^https?:\/\/[^/]+\//, '')
        .replace(/\.git$/, '');
    const parts = cleaned.split('/').filter(Boolean);
    const repo = parts.pop();
    const owner = parts.pop();
    if (!owner || !repo) {
        throw new Error(`TARGET_REPO must be in "owner/repo" format or a GitHub URL, got: ${raw}`);
    }
    return { owner, repo };
}
//# sourceMappingURL=config.js.map