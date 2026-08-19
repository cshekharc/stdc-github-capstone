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

// Minimal surface this client needs; avoids depending on @octokit/rest's own
// types directly since it's ESM-only and this project targets CommonJS.
export interface GitHubApiClient {
  repos: {
    getContent(params: GetContentParams): Promise<{ data: unknown }>;
  };
  pulls: {
    create(params: CreatePullRequestParams): Promise<{ data: { html_url: string; number: number } }>;
  };
}

// NOTE: requires GH_TOKEN to be provisioned (impl-plan.md task 9); constructor
// fails fast rather than silently operating unauthenticated.
export class GitHubClient {
  private readonly octokitPromise: Promise<GitHubApiClient>;

  constructor(
    token: string,
    octokitFactory?: (token: string) => GitHubApiClient | Promise<GitHubApiClient>,
  ) {
    if (!token) {
      throw new Error('GitHub token is required to construct GitHubClient');
    }
    this.octokitPromise = Promise.resolve(
      octokitFactory ? octokitFactory(token) : createDefaultOctokit(token),
    );
  }

  async getRepositoryContents(
    owner: string,
    repo: string,
    path = '',
    ref = 'main',
  ): Promise<RepoContentEntry | RepoContentEntry[]> {
    const octokit = await this.octokitPromise;
    const response = await octokit.repos.getContent({ owner, repo, path, ref });
    return response.data as RepoContentEntry | RepoContentEntry[];
  }

  async createPullRequest(params: CreatePullRequestParams): Promise<{ url: string; number: number }> {
    const octokit = await this.octokitPromise;
    const response = await octokit.pulls.create(params);
    return { url: response.data.html_url, number: response.data.number };
  }
}

// Loaded dynamically because @octokit/rest ships ESM-only and this project
// compiles to CommonJS; only exercised when no fake octokit is injected.
async function createDefaultOctokit(token: string): Promise<GitHubApiClient> {
  const { Octokit } = await import('@octokit/rest');
  return new Octokit({ auth: token }) as unknown as GitHubApiClient;
}
