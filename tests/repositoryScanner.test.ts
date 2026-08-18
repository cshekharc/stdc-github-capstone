import { RepositoryScanner, RepositoryScanError } from '../src/repositoryScanner';
import { RepoContentEntry } from '../src/githubClient';

function encode(content: string): string {
  return Buffer.from(content, 'utf-8').toString('base64');
}

const NO_DELAY_RETRY = { baseDelayMs: 0, sleepFn: async () => undefined };

function httpError(status: number, message = 'error'): Error & { status: number } {
  const error = new Error(message) as Error & { status: number };
  error.status = status;
  return error;
}

describe('RepositoryScanner', () => {
  it('scans a flat repo and decodes file contents', async () => {
    const getRepositoryContents = jest.fn(async (_owner: string, _repo: string, path: string) => {
      if (path === '') {
        return [
          { path: 'package.json', type: 'file' } as RepoContentEntry,
          { path: 'README.md', type: 'file' } as RepoContentEntry,
        ];
      }
      if (path === 'package.json') {
        return { path: 'package.json', type: 'file', content: encode('{"name":"demo"}') };
      }
      if (path === 'README.md') {
        return { path: 'README.md', type: 'file', content: encode('# Demo') };
      }
      throw new Error(`unexpected path: ${path}`);
    });

    const scanner = new RepositoryScanner({ getRepositoryContents });
    const files = await scanner.scanRepository('acme', 'widgets');

    expect(files).toEqual(
      expect.arrayContaining([
        { path: 'package.json', content: '{"name":"demo"}' },
        { path: 'README.md', content: '# Demo' },
      ]),
    );
    expect(files).toHaveLength(2);
  });

  it('recurses into nested directories and flattens results', async () => {
    const getRepositoryContents = jest.fn(async (_owner: string, _repo: string, path: string) => {
      if (path === '') {
        return [{ path: 'src', type: 'dir' } as RepoContentEntry];
      }
      if (path === 'src') {
        return [{ path: 'src/index.ts', type: 'file' } as RepoContentEntry];
      }
      if (path === 'src/index.ts') {
        return { path: 'src/index.ts', type: 'file', content: encode('export {};') };
      }
      throw new Error(`unexpected path: ${path}`);
    });

    const scanner = new RepositoryScanner({ getRepositoryContents });
    const files = await scanner.scanRepository('acme', 'widgets');

    expect(files).toEqual([{ path: 'src/index.ts', content: 'export {};' }]);
  });

  it('returns an empty array for an empty repository', async () => {
    const getRepositoryContents = jest.fn(async () => []);

    const scanner = new RepositoryScanner({ getRepositoryContents });
    const files = await scanner.scanRepository('acme', 'empty-repo');

    expect(files).toEqual([]);
  });

  it('scans against the specified ref instead of main when given', async () => {
    const getRepositoryContents = jest.fn(async () => []);

    const scanner = new RepositoryScanner({ getRepositoryContents });
    await scanner.scanRepository('acme', 'widgets', 'feature-branch');

    expect(getRepositoryContents).toHaveBeenCalledWith('acme', 'widgets', '', 'feature-branch');
  });

  describe('error handling', () => {
    it('retries on a transient 500 error and succeeds', async () => {
      const getRepositoryContents = jest
        .fn()
        .mockRejectedValueOnce(httpError(500))
        .mockResolvedValueOnce([]);

      const scanner = new RepositoryScanner({ getRepositoryContents }, NO_DELAY_RETRY);
      const files = await scanner.scanRepository('acme', 'widgets');

      expect(files).toEqual([]);
      expect(getRepositoryContents).toHaveBeenCalledTimes(2);
    });

    it('retries on a 429 (secondary rate limit) error', async () => {
      const getRepositoryContents = jest
        .fn()
        .mockRejectedValueOnce(httpError(429))
        .mockResolvedValueOnce([]);

      const scanner = new RepositoryScanner({ getRepositoryContents }, NO_DELAY_RETRY);
      await scanner.scanRepository('acme', 'widgets');

      expect(getRepositoryContents).toHaveBeenCalledTimes(2);
    });

    it('fails fast (no retry) with kind auth_error on a 401', async () => {
      const getRepositoryContents = jest.fn().mockRejectedValue(httpError(401));

      const scanner = new RepositoryScanner({ getRepositoryContents }, NO_DELAY_RETRY);

      await expect(scanner.scanRepository('acme', 'widgets')).rejects.toMatchObject({
        kind: 'auth_error',
      });
      expect(getRepositoryContents).toHaveBeenCalledTimes(1);
    });

    it('fails fast (no retry) with kind not_found on a 404', async () => {
      const getRepositoryContents = jest.fn().mockRejectedValue(httpError(404));

      const scanner = new RepositoryScanner({ getRepositoryContents }, NO_DELAY_RETRY);

      await expect(scanner.scanRepository('acme', 'missing-repo')).rejects.toMatchObject({
        kind: 'not_found',
      });
      expect(getRepositoryContents).toHaveBeenCalledTimes(1);
    });

    it('throws transient_exhausted after maxAttempts persistent 500s', async () => {
      const getRepositoryContents = jest.fn().mockRejectedValue(httpError(503));

      const scanner = new RepositoryScanner(
        { getRepositoryContents },
        { ...NO_DELAY_RETRY, maxAttempts: 3 },
      );

      await expect(scanner.scanRepository('acme', 'widgets')).rejects.toMatchObject({
        kind: 'transient_exhausted',
      });
      expect(getRepositoryContents).toHaveBeenCalledTimes(3);
    });

    it('rethrows an error with no recognizable status as-is', async () => {
      const rawError = new Error('network down');
      const getRepositoryContents = jest.fn().mockRejectedValue(rawError);

      const scanner = new RepositoryScanner({ getRepositoryContents }, NO_DELAY_RETRY);

      await expect(scanner.scanRepository('acme', 'widgets')).rejects.toBe(rawError);
    });

    it('exposes RepositoryScanError as the thrown error class', async () => {
      const getRepositoryContents = jest.fn().mockRejectedValue(httpError(401));

      const scanner = new RepositoryScanner({ getRepositoryContents }, NO_DELAY_RETRY);

      await expect(scanner.scanRepository('acme', 'widgets')).rejects.toBeInstanceOf(RepositoryScanError);
    });
  });
});
