// Reads and validates required credentials/settings from environment variables (NFR-02).
// Tokens are never logged or returned in any serialized/debug form.
export interface AppConfig {
  githubToken: string;
  confluenceToken: string;
  confluenceEmail?: string;
  confluenceBaseUrl: string;
  targetRepoOwner: string;
  targetRepoName: string;
  targetBranch: string;
  templatePageId: string;
  targetPageId: string;
  dbPath: string;
  factHistoryPath: string;
  webhookSecret?: string;
  webhookPort: number;
}

export class ConfigError extends Error {
  constructor(missingVars: string[]) {
    super(`Missing required environment variable(s): ${missingVars.join(', ')}`);
    this.name = 'ConfigError';
  }
}

const REQUIRED_ENV_VARS = [
  'GH_TOKEN',
  'CONFLUENCE_TOKEN',
  'CONFLUENCE_BASE_URL',
  'TARGET_REPO',
  'TEMPLATE_PAGE_ID',
  'TARGET_PAGE_ID',
] as const;

export function loadConfig(env: NodeJS.ProcessEnv = process.env): AppConfig {
  const missing = REQUIRED_ENV_VARS.filter((key) => !env[key]?.trim());
  if (missing.length > 0) {
    throw new ConfigError(missing);
  }

  const { owner, repo } = parseTargetRepo(env.TARGET_REPO as string);

  return {
    githubToken: env.GH_TOKEN as string,
    confluenceToken: env.CONFLUENCE_TOKEN as string,
    confluenceEmail: env.CONFLUENCE_EMAIL?.trim() || undefined,
    confluenceBaseUrl: (env.CONFLUENCE_BASE_URL as string).trim().replace(/\/+$/, ''),
    targetRepoOwner: owner,
    targetRepoName: repo,
    targetBranch: env.TARGET_BRANCH?.trim() || 'main',
    templatePageId: (env.TEMPLATE_PAGE_ID as string).trim(),
    targetPageId: (env.TARGET_PAGE_ID as string).trim(),
    dbPath: env.DB_PATH?.trim() || './data/runs.sqlite',
    factHistoryPath: env.FACT_HISTORY_PATH?.trim() || './data/fact-history.sqlite',
    webhookSecret: env.WEBHOOK_SECRET?.trim() || undefined,
    webhookPort: parseInt(env.WEBHOOK_PORT?.trim() || '3000', 10),
  };
}

// Accepts "owner/repo", a full GitHub URL, or either with a trailing ".git".
function parseTargetRepo(raw: string): { owner: string; repo: string } {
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
