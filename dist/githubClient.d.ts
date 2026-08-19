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
interface CreatePullRequestParams {
    owner: string;
    repo: string;
    title: string;
    head: string;
    base: string;
    body: string;
}
export interface GitHubApiClient {
    repos: {
        getContent(params: GetContentParams): Promise<{
            data: unknown;
        }>;
    };
    pulls: {
        create(params: CreatePullRequestParams): Promise<{
            data: {
                html_url: string;
                number: number;
            };
        }>;
    };
}
export declare class GitHubClient {
    private readonly octokitPromise;
    constructor(token: string, octokitFactory?: (token: string) => GitHubApiClient | Promise<GitHubApiClient>);
    getRepositoryContents(owner: string, repo: string, path?: string, ref?: string): Promise<RepoContentEntry | RepoContentEntry[]>;
    createPullRequest(params: CreatePullRequestParams): Promise<{
        url: string;
        number: number;
    }>;
}
export {};
