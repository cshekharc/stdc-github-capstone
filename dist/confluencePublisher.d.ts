import { ConfluenceClient } from './confluenceClient';
import { FactHistoryStore } from './factHistoryStore';
import { MergedSection } from './sectionMerger';
import { ClassifiedFact } from './factValidator';
export type PublishErrorKind = 'auth_error' | 'exhausted_retries';
export declare class ConfluencePublishError extends Error {
    readonly kind: PublishErrorKind;
    constructor(message: string, kind: PublishErrorKind);
}
export interface PublishRetryOptions {
    maxAttempts?: number;
    baseDelayMs?: number;
    sleepFn?: (ms: number) => Promise<void>;
}
export interface PublishResult {
    published: boolean;
}
export declare class ConfluencePublisher {
    private readonly client;
    private readonly historyStore?;
    private readonly retry;
    constructor(client: Pick<ConfluenceClient, 'getPage' | 'updatePage'>, historyStore?: Pick<FactHistoryStore, "recordPublishedFacts"> | undefined, retryOptions?: PublishRetryOptions);
    publish(pageId: string, sections: MergedSection[], factsBySection?: Record<string, ClassifiedFact[]>): Promise<PublishResult>;
    private updateWithRetry;
    private recordPublishedFacts;
}
