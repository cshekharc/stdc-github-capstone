export type RunStatus = 'in_progress' | 'pending_review' | 'completed' | 'failed';
export interface RunRecord {
    id: string;
    status: RunStatus;
    data: Record<string, unknown>;
    createdAt: string;
    updatedAt: string;
}
export declare class RunStateStore {
    private readonly db;
    constructor(filePath: string);
    createRun(id: string, status: RunStatus, data?: Record<string, unknown>): RunRecord;
    getRun(id: string): RunRecord | undefined;
    updateRunStatus(id: string, status: RunStatus, data?: Record<string, unknown>): RunRecord;
    listRunsByStatus(status: RunStatus): RunRecord[];
    getLastCompletedRun(): RunRecord | undefined;
    close(): void;
}
