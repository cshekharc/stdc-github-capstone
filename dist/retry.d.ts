export interface RetryOptions {
    maxAttempts?: number;
    baseDelayMs?: number;
    sleepFn?: (ms: number) => Promise<void>;
}
export declare const DEFAULT_RETRY: Required<RetryOptions>;
export declare function resolveRetryOptions(options?: RetryOptions): Required<RetryOptions>;
export declare function withRetry<T>(operation: () => Promise<T>, retry: Required<RetryOptions>, classify: (error: unknown, attempt: number, maxAttempts: number) => RetryDecision): Promise<T>;
export type RetryDecision = {
    action: 'retry';
} | {
    action: 'throw';
    error: unknown;
} | {
    action: 'rethrow';
};
