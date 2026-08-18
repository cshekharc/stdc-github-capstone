import { PipelineOrchestrator } from './orchestrator';
export interface PullRequestMergedPayload {
    action: string;
    pull_request: {
        merged: boolean;
        head: {
            ref: string;
        };
    };
}
export interface ResumeResult {
    resumed: boolean;
    runId?: string;
    reason?: string;
}
export declare class PrMergeResumeHandler {
    private readonly orchestrator;
    constructor(orchestrator: Pick<PipelineOrchestrator, 'transition'>);
    handle(payload: PullRequestMergedPayload): ResumeResult;
}
