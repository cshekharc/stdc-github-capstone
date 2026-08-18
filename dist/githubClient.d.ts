export interface RepoContentEntry {
    path: string;
    type: string;
    content?: string;
}
interface GetContentParams {
    owner: string;
    repo: string;
    path: string;
    ref: string;
}
export interface GitHubApiClient {
    repos: {
        getContent(params: GetContentParams): Promise<{
            data: unknown;
        }>;
    };
}
export declare class GitHubClient {
    private readonly octokitPromise;
    constructor(token: string, octokitFactory?: (token: string) => GitHubApiClient | Promise<GitHubApiClient>);
    getRepositoryContents(owner: string, repo: string, path?: string, ref?: string): Promise<RepoContentEntry | RepoContentEntry[]>;
}
export {};
