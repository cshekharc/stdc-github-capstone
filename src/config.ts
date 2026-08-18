// Reads and validates required credentials from environment variables (NFR-02).
// Tokens are never logged or returned in any serialized/debug form.
export interface AppConfig {
  githubToken: string;
  confluenceToken: string;
}

export class ConfigError extends Error {
  constructor(missingVars: string[]) {
    super(`Missing required environment variable(s): ${missingVars.join(', ')}`);
    this.name = 'ConfigError';
  }
}

const REQUIRED_ENV_VARS = ['GH_TOKEN', 'CONFLUENCE_TOKEN'] as const;

export function loadConfig(env: NodeJS.ProcessEnv = process.env): AppConfig {
  const missing = REQUIRED_ENV_VARS.filter((key) => !env[key]?.trim());
  if (missing.length > 0) {
    throw new ConfigError(missing);
  }

  return {
    githubToken: env.GH_TOKEN as string,
    confluenceToken: env.CONFLUENCE_TOKEN as string,
  };
}
