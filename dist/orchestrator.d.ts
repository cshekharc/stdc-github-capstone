import { RunStateStore, RunRecord, RunStatus } from './runStateStore';
export declare class InvalidTransitionError extends Error {
    constructor(from: RunStatus, to: RunStatus);
}
export declare class PipelineOrchestrator {
    private readonly store;
    constructor(store: RunStateStore);
    startRun(id: string, data?: Record<string, unknown>): RunRecord;
    transition(id: string, to: RunStatus, data?: Record<string, unknown>): RunRecord;
    resumeIncompleteRuns(): RunRecord[];
}
