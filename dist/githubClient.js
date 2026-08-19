"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.GitHubClient = void 0;
// NOTE: requires GH_TOKEN to be provisioned (impl-plan.md task 9); constructor
// fails fast rather than silently operating unauthenticated.
class GitHubClient {
    octokitPromise;
    constructor(token, octokitFactory) {
        if (!token) {
            throw new Error('GitHub token is required to construct GitHubClient');
        }
        this.octokitPromise = Promise.resolve(octokitFactory ? octokitFactory(token) : createDefaultOctokit(token));
    }
    async getRepositoryContents(owner, repo, path = '', ref = 'main') {
        const octokit = await this.octokitPromise;
        const response = await octokit.repos.getContent({ owner, repo, path, ref });
        return response.data;
    }
    async createPullRequest(params) {
        const octokit = await this.octokitPromise;
        const response = await octokit.pulls.create(params);
        return { url: response.data.html_url, number: response.data.number };
    }
}
exports.GitHubClient = GitHubClient;
// Loaded dynamically because @octokit/rest ships ESM-only and this project
// compiles to CommonJS; only exercised when no fake octokit is injected.
async function createDefaultOctokit(token) {
    const { Octokit } = await import('@octokit/rest');
    return new Octokit({ auth: token });
}
//# sourceMappingURL=githubClient.js.map