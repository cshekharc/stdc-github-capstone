import { ConfluenceClient } from './confluenceClient';
import { FactHistoryStore } from './factHistoryStore';
import { MergedSection } from './sectionMerger';
import { ClassifiedFact } from './factValidator';
import { RetryOptions, resolveRetryOptions, withRetry } from './retry';

export type PublishErrorKind = 'auth_error' | 'exhausted_retries';

export class ConfluencePublishError extends Error {
  constructor(message: string, public readonly kind: PublishErrorKind) {
    super(message);
    this.name = 'ConfluencePublishError';
  }
}

export interface PublishResult {
  published: boolean;
}

// Writes the assembled page in a single request (atomic: no partial-section
// writes survive an exhausted retry); retries on rate limiting, fails fast on
// auth errors, and records newly published facts to Fact History Store.
export class ConfluencePublisher {
  private readonly retry: Required<RetryOptions>;

  constructor(
    private readonly client: Pick<ConfluenceClient, 'getPage' | 'updatePage'>,
    private readonly historyStore?: Pick<FactHistoryStore, 'recordPublishedFacts'>,
    retryOptions: RetryOptions = {},
  ) {
    this.retry = resolveRetryOptions(retryOptions);
  }

  async publish(
    pageId: string,
    sections: MergedSection[],
    factsBySection: Record<string, ClassifiedFact[]> = {},
  ): Promise<PublishResult> {
    if (!sections.some((s) => s.changed)) {
      return { published: false };
    }

    const page = await this.client.getPage(pageId);
    const newBody = assembleBody(sections);

    await this.updateWithRetry(pageId, page.title, newBody, page.version + 1);
    this.recordPublishedFacts(sections, factsBySection);
    return { published: true };
  }

  private async updateWithRetry(pageId: string, title: string, body: string, version: number): Promise<void> {
    await withRetry(
      () => this.client.updatePage(pageId, title, body, version),
      this.retry,
      (error, attempt, maxAttempts) => {
        const kind = classifyPublishError(error);

        if (kind === 'auth_error') {
          return {
            action: 'throw',
            error: new ConfluencePublishError('Confluence authentication failed during publish', 'auth_error'),
          };
        }
        if (kind === 'rate_limited') {
          if (attempt < maxAttempts) {
            return { action: 'retry' };
          }
          return {
            action: 'throw',
            error: new ConfluencePublishError(
              `Publish failed after ${attempt} attempts due to persistent rate limiting`,
              'exhausted_retries',
            ),
          };
        }
        return { action: 'rethrow' };
      },
    );
  }

  private recordPublishedFacts(sections: MergedSection[], factsBySection: Record<string, ClassifiedFact[]>): void {
    if (!this.historyStore) {
      return;
    }
    for (const section of sections) {
      if (!section.changed) {
        continue;
      }
      const verifiedFacts = (factsBySection[section.id] ?? []).filter((f) => f.status === 'verified');
      if (verifiedFacts.length === 0) {
        continue;
      }
      const record = Object.fromEntries(verifiedFacts.map((f) => [f.name, f.version]));
      this.historyStore.recordPublishedFacts(section.id, record);
    }
  }
}

function assembleBody(sections: MergedSection[]): string {
  return sections.map((s) => `<h2>${s.heading}</h2>${s.contentXhtml}`).join('\n');
}

function classifyPublishError(error: unknown): 'auth_error' | 'rate_limited' | 'other' {
  if (error && typeof error === 'object' && 'kind' in error) {
    const kind = (error as { kind?: string }).kind;
    if (kind === 'auth_error') return 'auth_error';
    if (kind === 'rate_limited') return 'rate_limited';
  }
  return 'other';
}
