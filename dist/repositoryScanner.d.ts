import { GitHubClient } from './githubClient';
import { RetryOptions } from './retry';
export interface ScannedFile {
    path: string;
    content: string;
}
export type ScanErrorKind = 'auth_error' | 'not_found' | 'transient_exhausted';
export declare class RepositoryScanError extends Error {
    readonly kind: ScanErrorKind;
    constructor(message: string, kind: ScanErrorKind);
}
export declare class RepositoryScanner {
    private readonly client;
    private readonly retry;
    constructor(client: Pick<GitHubClient, 'getRepositoryContents'>, retryOptions?: RetryOptions);
    scanRepository(owner: string, repo: string, ref?: string): Promise<ScannedFile[]>;
    private scanPath;
    private fetchFile;
    private getContentWithRetry;
}
