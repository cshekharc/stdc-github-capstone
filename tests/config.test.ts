import { loadConfig, ConfigError } from '../src/config';

const FULL_ENV = {
  GH_TOKEN: 'gh-123',
  CONFLUENCE_TOKEN: 'conf-456',
  CONFLUENCE_BASE_URL: 'https://example.atlassian.net/wiki/',
  TARGET_REPO: 'acme/widgets',
  TEMPLATE_PAGE_ID: '111',
  TARGET_PAGE_ID: '222',
};

describe('loadConfig', () => {
  it('returns all settings when required env vars are present', () => {
    const config = loadConfig(FULL_ENV);

    expect(config).toEqual({
      githubToken: 'gh-123',
      confluenceToken: 'conf-456',
      confluenceBaseUrl: 'https://example.atlassian.net/wiki',
      targetRepoOwner: 'acme',
      targetRepoName: 'widgets',
      targetBranch: 'main',
      templatePageId: '111',
      targetPageId: '222',
      dbPath: './data/runs.sqlite',
      factHistoryPath: './data/fact-history.sqlite',
      webhookSecret: undefined,
      webhookPort: 3000,
    });
  });

  it('throws ConfigError listing all missing env vars', () => {
    expect(() => loadConfig({})).toThrow(ConfigError);
    expect(() => loadConfig({})).toThrow(
      'GH_TOKEN, CONFLUENCE_TOKEN, CONFLUENCE_BASE_URL, TARGET_REPO, TEMPLATE_PAGE_ID, TARGET_PAGE_ID',
    );
  });

  it('throws ConfigError when only one required env var is missing', () => {
    const withoutTargetPage = { ...FULL_ENV };
    delete (withoutTargetPage as Partial<typeof FULL_ENV>).TARGET_PAGE_ID;
    expect(() => loadConfig(withoutTargetPage)).toThrow(
      'Missing required environment variable(s): TARGET_PAGE_ID',
    );
  });

  it('treats a blank/whitespace-only value as missing', () => {
    expect(() => loadConfig({ ...FULL_ENV, GH_TOKEN: '   ' })).toThrow('GH_TOKEN');
  });

  it('parses a GitHub URL with a .git suffix into owner/repo', () => {
    const config = loadConfig({ ...FULL_ENV, TARGET_REPO: 'https://github.com/acme/widgets.git' });
    expect(config.targetRepoOwner).toBe('acme');
    expect(config.targetRepoName).toBe('widgets');
  });

  it('throws when TARGET_REPO cannot be parsed into owner/repo', () => {
    expect(() => loadConfig({ ...FULL_ENV, TARGET_REPO: 'widgets' })).toThrow(
      'TARGET_REPO must be in "owner/repo" format',
    );
  });

  it('applies defaults for optional branch and db path settings', () => {
    const config = loadConfig({ ...FULL_ENV, TARGET_BRANCH: 'develop', DB_PATH: './runs.db' });
    expect(config.targetBranch).toBe('develop');
    expect(config.dbPath).toBe('./runs.db');
  });

  it('reads WEBHOOK_SECRET when set and leaves undefined when absent', () => {
    const withSecret = loadConfig({ ...FULL_ENV, WEBHOOK_SECRET: 'my-secret' });
    expect(withSecret.webhookSecret).toBe('my-secret');

    const withoutSecret = loadConfig(FULL_ENV);
    expect(withoutSecret.webhookSecret).toBeUndefined();
  });

  it('reads WEBHOOK_PORT and defaults to 3000', () => {
    const withPort = loadConfig({ ...FULL_ENV, WEBHOOK_PORT: '4567' });
    expect(withPort.webhookPort).toBe(4567);

    const withDefault = loadConfig(FULL_ENV);
    expect(withDefault.webhookPort).toBe(3000);
  });

  it('trims whitespace from WEBHOOK_SECRET', () => {
    const config = loadConfig({ ...FULL_ENV, WEBHOOK_SECRET: '  trimmed  ' });
    expect(config.webhookSecret).toBe('trimmed');
  });
});
