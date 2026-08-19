import { PrMergeResumeHandler } from './prMergeResumeHandler';
export type ResumeCallback = (runId: string) => Promise<void>;
export declare class WebhookServer {
    private readonly secret;
    private readonly resumeHandler;
    private readonly onResumed;
    private readonly httpServer;
    constructor(secret: string, resumeHandler: PrMergeResumeHandler, onResumed: ResumeCallback);
    private handle;
    start(port: number): Promise<number>;
    stop(): Promise<void>;
}
