import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';

import { getAppName, runPipeline, PipelineDependencies } from '../src/index';
import { AppConfig } from '../src/config';
import { RunStateStore } from '../src/runStateStore';
import { FactHistoryStore } from '../src/factHistoryStore';

describe('project scaffolding', () => {
  it('compiles and runs a TypeScript module under Jest', () => {
    expect(getAppName()).toBe('sdlc-github-copilot');
  });
});

describe('runPipeline', () => {
  let config: AppConfig;
  let deps: PipelineDependencies;
  let runStateStore: RunStateStore;
  let factHistoryStore: FactHistoryStore;
  let dbPath: string;
  let factHistoryPath: string;

  beforeEach(() => {
    dbPath = path.join(os.tmpdir(), `index-run-state-${Date.now()}-${Math.random()}.sqlite`);
    factHistoryPath = path.join(os.tmpdir(), `index-fact-history-${Date.now()}-${Math.random()}.sqlite`);
    runStateStore = new RunStateStore(dbPath);
    factHistoryStore = new FactHistoryStore(factHistoryPath);

    config = {
      githubToken: 'gh-token',
      confluenceToken: 'conf-token',
      confluenceBaseUrl: 'https://example.atlassian.net/wiki',
      targetRepoOwner: 'acme',
      targetRepoName: 'widgets',
      targetBranch: 'main',
      templatePageId: '999',
      targetPageId: '999',
      dbPath,
      factHistoryPath,
    };

    deps = {
      githubClient: {
        getRepositoryContents: jest.fn(async (_owner: string, _repo: string, filePath: string) => {
          if (filePath === '') {
            return [{ path: 'package.json', type: 'file' }];
          }
          return {
            path: 'package.json',
            type: 'file',
            content: Buffer.from(JSON.stringify({ dependencies: { lodash: '4.17.21' } })).toString('base64'),
          };
        }),
        createPullRequest: jest
          .fn()
          .mockResolvedValue({ url: 'https://github.com/acme/widgets/pull/1', number: 1 }),
      },
      confluenceClient: {
        getPage: jest.fn().mockResolvedValue({
          id: '999',
          title: 'Widgets Docs',
          version: 7,
          storageValue: '<h1>Overview</h1><p>Intro</p><h2>Dependencies</h2><p>placeholder</p>',
        }),
        updatePage: jest.fn().mockResolvedValue(undefined),
      },
      runStateStore,
      factHistoryStore,
    };
  });

  afterEach(() => {
    runStateStore.close();
    factHistoryStore.close();
    for (const base of [dbPath, factHistoryPath]) {
      for (const suffix of ['', '-wal', '-shm']) {
        const file = base + suffix;
        if (fs.existsSync(file)) fs.unlinkSync(file);
      }
    }
  });

  it('scans the repo, validates facts, and opens a review PR (fakes substituting for live GitHub/Confluence)', async () => {
    const result = await runPipeline(config, deps);

    expect(result.integrityFailed).toBe(false);
    expect(result.reviewPr).toEqual({ url: 'https://github.com/acme/widgets/pull/1', number: 1 });
    expect(deps.githubClient.createPullRequest).toHaveBeenCalledWith(
      expect.objectContaining({ owner: 'acme', repo: 'widgets', base: 'main' }),
    );
    expect(runStateStore.getRun(result.runId)?.status).toBe('pending_review');
  });
});
