import { ConfluenceClient } from './confluenceClient';
import { FactHistoryStore } from './factHistoryStore';
import { MergedSection } from './sectionMerger';
import { ClassifiedFact } from './factValidator';

export type PublishErrorKind = 'auth_error' | 'exhausted_retries';

export class ConfluencePublishError extends Error {
  constructor(message: string, public readonly kind: PublishErrorKind) {
    super(message);
    this.name = 'ConfluencePublishError';
  }
}

export interface PublishRetryOptions {
  maxAttempts?: number;
  baseDelayMs?: number;
  sleepFn?: (ms: number) => Promise<void>;
}

const DEFAULT_RETRY: Required<PublishRetryOptions> = {
  maxAttempts: 3,
  baseDelayMs: 100,
  sleepFn: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
};

export interface PublishResult {
  published: boolean;
}

// Writes the assembled page in a single request (atomic: no partial-section
// writes survive an exhausted retry); retries on rate limiting, fails fast on
// auth errors, and records newly published facts to Fact History Store.
export class ConfluencePublisher {
  private readonly retry: Required<PublishRetryOptions>;

  constructor(
    private readonly client: Pick<ConfluenceClient, 'getPage' | 'updatePage'>,
    private readonly historyStore?: Pick<FactHistoryStore, 'recordPublishedFacts'>,
    retryOptions: PublishRetryOptions = {},
  ) {
    this.retry = { ...DEFAULT_RETRY, ...retryOptions };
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
    let attempt = 0;
    for (;;) {
      attempt++;
      try {
        await this.client.updatePage(pageId, title, body, version);
        return;
      } catch (error) {
        const kind = classifyPublishError(error);

        if (kind === 'auth_error') {
          throw new ConfluencePublishError('Confluence authentication failed during publish', 'auth_error');
        }
        if (kind === 'rate_limited') {
          if (attempt < this.retry.maxAttempts) {
            await this.retry.sleepFn(this.retry.baseDelayMs * 2 ** (attempt - 1));
            continue;
          }
          throw new ConfluencePublishError(
            `Publish failed after ${attempt} attempts due to persistent rate limiting`,
            'exhausted_retries',
          );
        }
        throw error;
      }
    }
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
