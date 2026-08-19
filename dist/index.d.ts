import { AppConfig } from './config';
import { GitHubClient } from './githubClient';
import { ConfluenceClient } from './confluenceClient';
import { RunStateStore } from './runStateStore';
import { FactHistoryStore } from './factHistoryStore';
export declare function getAppName(): string;
export interface PipelineRunResult {
    runId: string;
    reviewPr?: {
        url: string;
        number: number;
    };
    integrityFailed: boolean;
    templateStructureChanged?: boolean;
}
export interface PipelineDependencies {
    githubClient: Pick<GitHubClient, 'getRepositoryContents' | 'createPullRequest'>;
    confluenceClient: Pick<ConfluenceClient, 'getPage' | 'updatePage'>;
    runStateStore: RunStateStore;
    factHistoryStore: FactHistoryStore;
}
export declare function acquireProcessLock(lockPath: string): void;
export declare function releaseProcessLock(lockPath: string): void;
export declare function buildPipelineDependencies(config: AppConfig): PipelineDependencies;
export declare function runPipeline(config: AppConfig, deps?: PipelineDependencies): Promise<PipelineRunResult>;
export declare function publishAfterApproval(runId: string, config: AppConfig, deps: PipelineDependencies): Promise<void>;
