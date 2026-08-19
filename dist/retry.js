"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.DEFAULT_RETRY = void 0;
exports.resolveRetryOptions = resolveRetryOptions;
exports.withRetry = withRetry;
exports.DEFAULT_RETRY = {
    maxAttempts: 3,
    baseDelayMs: 100,
    sleepFn: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
};
function resolveRetryOptions(options = {}) {
    return { ...exports.DEFAULT_RETRY, ...options };
}
// Shared exponential-backoff retry loop. `classify` decides per-attempt
// whether an error is retryable, a fail-fast condition (throws immediately),
// or exhausted (throws once maxAttempts is reached).
async function withRetry(operation, retry, classify) {
    let attempt = 0;
    for (;;) {
        attempt++;
        try {
            return await operation();
        }
        catch (error) {
            const decision = classify(error, attempt, retry.maxAttempts);
            if (decision.action === 'throw') {
                throw decision.error;
            }
            if (decision.action === 'retry') {
                await retry.sleepFn(retry.baseDelayMs * 2 ** (attempt - 1));
                continue;
            }
            throw error;
        }
    }
}
//# sourceMappingURL=retry.js.map