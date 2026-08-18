import { GitHubClient, RepoContentEntry } from './githubClient';

export interface ScannedFile {
  path: string;
  content: string;
}

export type ScanErrorKind = 'auth_error' | 'not_found' | 'transient_exhausted';

export class RepositoryScanError extends Error {
  constructor(message: string, public readonly kind: ScanErrorKind) {
    super(message);
    this.name = 'RepositoryScanError';
  }
}

export interface RetryOptions {
  maxAttempts?: number;
  baseDelayMs?: number;
  sleepFn?: (ms: number) => Promise<void>;
}

const DEFAULT_RETRY: Required<RetryOptions> = {
  maxAttempts: 3,
  baseDelayMs: 100,
  sleepFn: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
};

// Fetches full repo contents for a branch (main by default) via GitHubClient.
// Transient errors (5xx/429) are retried with backoff; permanent errors
// (401/404) fail fast as a distinct, non-retried RepositoryScanError.
export class RepositoryScanner {
  private readonly retry: Required<RetryOptions>;

  constructor(
    private readonly client: Pick<GitHubClient, 'getRepositoryContents'>,
    retryOptions: RetryOptions = {},
  ) {
    this.retry = { ...DEFAULT_RETRY, ...retryOptions };
  }

  async scanRepository(owner: string, repo: string, ref = 'main'): Promise<ScannedFile[]> {
    return this.scanPath(owner, repo, '', ref);
  }

  private async scanPath(owner: string, repo: string, path: string, ref: string): Promise<ScannedFile[]> {
    const entries = await this.getContentWithRetry(owner, repo, path, ref);
    const entryList = toArray(entries);

    const files: ScannedFile[] = [];
    for (const entry of entryList) {
      if (entry.type === 'dir') {
        files.push(...(await this.scanPath(owner, repo, entry.path, ref)));
      } else if (entry.type === 'file') {
        files.push(await this.fetchFile(owner, repo, entry.path, ref));
      }
    }
    return files;
  }

  private async fetchFile(owner: string, repo: string, path: string, ref: string): Promise<ScannedFile> {
    const entry = toArray(await this.getContentWithRetry(owner, repo, path, ref))[0];
    return {
      path: entry.path,
      content: entry.content ? Buffer.from(entry.content, 'base64').toString('utf-8') : '',
    };
  }

  private async getContentWithRetry(
    owner: string,
    repo: string,
    path: string,
    ref: string,
  ): Promise<RepoContentEntry | RepoContentEntry[]> {
    let attempt = 0;
    for (;;) {
      attempt++;
      try {
        return await this.client.getRepositoryContents(owner, repo, path, ref);
      } catch (error) {
        const status = getStatus(error);

        if (status === 401) {
          throw new RepositoryScanError(`Authentication failed while scanning "${path || '/'}"`, 'auth_error');
        }
        if (status === 404) {
          throw new RepositoryScanError(`Repository or path not found: "${path || '/'}"`, 'not_found');
        }
        if (isTransient(status)) {
          if (attempt < this.retry.maxAttempts) {
            await this.retry.sleepFn(this.retry.baseDelayMs * 2 ** (attempt - 1));
            continue;
          }
          throw new RepositoryScanError(
            `Transient error persisted after ${attempt} attempts scanning "${path || '/'}"`,
            'transient_exhausted',
          );
        }
        throw error;
      }
    }
  }
}

function getStatus(error: unknown): number | undefined {
  if (typeof error === 'object' && error !== null && 'status' in error) {
    return (error as { status?: number }).status;
  }
  return undefined;
}

function isTransient(status: number | undefined): boolean {
  return status !== undefined && (status >= 500 || status === 429);
}

function toArray(entries: RepoContentEntry | RepoContentEntry[]): RepoContentEntry[] {
  return Array.isArray(entries) ? entries : [entries];
}
