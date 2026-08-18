import { loadConfig, ConfigError } from '../src/config';

describe('loadConfig', () => {
  it('returns tokens when both required env vars are present', () => {
    const config = loadConfig({ GH_TOKEN: 'gh-123', CONFLUENCE_TOKEN: 'conf-456' });

    expect(config).toEqual({
      githubToken: 'gh-123',
      confluenceToken: 'conf-456',
    });
  });

  it('throws ConfigError listing all missing env vars', () => {
    expect(() => loadConfig({})).toThrow(ConfigError);
    expect(() => loadConfig({})).toThrow('GH_TOKEN, CONFLUENCE_TOKEN');
  });

  it('throws ConfigError when only one required env var is missing', () => {
    expect(() => loadConfig({ GH_TOKEN: 'gh-123' })).toThrow(
      'Missing required environment variable(s): CONFLUENCE_TOKEN',
    );
  });

  it('treats a blank/whitespace-only value as missing', () => {
    expect(() =>
      loadConfig({ GH_TOKEN: '   ', CONFLUENCE_TOKEN: 'conf-456' }),
    ).toThrow('GH_TOKEN');
  });
});
