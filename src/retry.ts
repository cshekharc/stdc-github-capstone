export interface RetryOptions {
  maxAttempts?: number;
  baseDelayMs?: number;
  sleepFn?: (ms: number) => Promise<void>;
}

export const DEFAULT_RETRY: Required<RetryOptions> = {
  maxAttempts: 3,
  baseDelayMs: 100,
  sleepFn: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
};

export function resolveRetryOptions(options: RetryOptions = {}): Required<RetryOptions> {
  return { ...DEFAULT_RETRY, ...options };
}

// Shared exponential-backoff retry loop. `classify` decides per-attempt
// whether an error is retryable, a fail-fast condition (throws immediately),
// or exhausted (throws once maxAttempts is reached).
export async function withRetry<T>(
  operation: () => Promise<T>,
  retry: Required<RetryOptions>,
  classify: (error: unknown, attempt: number, maxAttempts: number) => RetryDecision,
): Promise<T> {
  let attempt = 0;
  for (;;) {
    attempt++;
    try {
      return await operation();
    } catch (error) {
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

export type RetryDecision =
  | { action: 'retry' }
  | { action: 'throw'; error: unknown }
  | { action: 'rethrow' };
