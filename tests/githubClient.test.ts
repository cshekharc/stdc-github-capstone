import { GitHubClient } from '../src/githubClient';

describe('GitHubClient', () => {
  it('throws when constructed without a token (GH_TOKEN not provisioned)', () => {
    expect(() => new GitHubClient('')).toThrow('GitHub token is required');
  });

  it('constructs successfully with a token, using the injected octokit factory', () => {
    const fakeOctokit = { repos: { getContent: jest.fn() } };
    const factory = jest.fn().mockReturnValue(fakeOctokit);

    const client = new GitHubClient('gh-token-123', factory);

    expect(client).toBeInstanceOf(GitHubClient);
    expect(factory).toHaveBeenCalledWith('gh-token-123');
  });

  it('fetches repository contents for the main branch by default', async () => {
    const fakeOctokit = {
      repos: {
        getContent: jest.fn().mockResolvedValue({
          data: [{ path: 'package.json', type: 'file' }],
        }),
      },
      pulls: { create: jest.fn() },
    };
    const client = new GitHubClient('gh-token-123', () => fakeOctokit);

    const result = await client.getRepositoryContents('acme', 'widgets');

    expect(fakeOctokit.repos.getContent).toHaveBeenCalledWith({
      owner: 'acme',
      repo: 'widgets',
      path: '',
      ref: 'main',
    });
    expect(result).toEqual([{ path: 'package.json', type: 'file' }]);
  });

  it('propagates errors from the underlying API call (e.g., 401/404)', async () => {
    const fakeOctokit = {
      repos: {
        getContent: jest.fn().mockRejectedValue(new Error('Not Found')),
      },
      pulls: { create: jest.fn() },
    };
    const client = new GitHubClient('gh-token-123', () => fakeOctokit);

    await expect(client.getRepositoryContents('acme', 'missing-repo')).rejects.toThrow('Not Found');
  });

  it('creates a pull request via the underlying API call', async () => {
    const fakeOctokit = {
      repos: { getContent: jest.fn() },
      pulls: {
        create: jest.fn().mockResolvedValue({
          data: { html_url: 'https://github.com/acme/widgets/pull/1', number: 1 },
        }),
      },
    };
    const client = new GitHubClient('gh-token-123', () => fakeOctokit);

    const result = await client.createPullRequest({
      owner: 'acme',
      repo: 'widgets',
      title: 'Doc sync review',
      head: 'doc-sync/run-1',
      base: 'main',
      body: 'draft',
    });

    expect(fakeOctokit.pulls.create).toHaveBeenCalledWith({
      owner: 'acme',
      repo: 'widgets',
      title: 'Doc sync review',
      head: 'doc-sync/run-1',
      base: 'main',
      body: 'draft',
    });
    expect(result).toEqual({ url: 'https://github.com/acme/widgets/pull/1', number: 1 });
  });
});
