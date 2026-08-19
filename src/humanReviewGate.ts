import { ClassifiedFact } from './factValidator';
import { withRetry, resolveRetryOptions, RetryOptions, RetryDecision } from './retry';

export interface PullRequestCreator {
  createPullRequest(params: {
    owner: string;
    repo: string;
    title: string;
    head: string;
    base: string;
    body: string;
  }): Promise<{ url: string; number: number }>;
}

// Opens a GitHub PR with the classified draft, labeled into Additions / Not
// Found / Regressions, for the human reviewer required before publish.
export class HumanReviewGate {
  private readonly retry: Required<RetryOptions>;

  constructor(
    private readonly prCreator: PullRequestCreator,
    retryOptions: RetryOptions = {},
  ) {
    this.retry = resolveRetryOptions(retryOptions);
  }

  async openReviewPr(
    owner: string,
    repo: string,
    runId: string,
    facts: ClassifiedFact[],
    base = 'main',
  ): Promise<{ url: string; number: number }> {
    return withRetry(
      () => this.prCreator.createPullRequest({
        owner,
        repo,
        title: `Doc sync review: run ${runId}`,
        head: `doc-sync/${runId}`,
        base,
        body: formatDraft(facts),
      }),
      this.retry,
      classifyPrError,
    );
  }
}

function classifyPrError(error: unknown, attempt: number, maxAttempts: number): RetryDecision {
  const status = (error as { status?: number }).status;
  if (status === 429) {
    if (attempt >= maxAttempts) {
      return {
        action: 'throw',
        error: new Error(`Rate limit exhausted opening review PR after ${maxAttempts} attempts`),
      };
    }
    return { action: 'retry' };
  }
  return { action: 'rethrow' };
}

export function formatDraft(facts: ClassifiedFact[]): string {
  const additions = facts.filter((f) => f.status === 'verified');
  const notFound = facts.filter((f) => f.status === 'not_found');
  const regressions = facts.filter((f) => f.status === 'regression');

  const sections = [
    renderSection('Additions', additions),
    renderSection('Not Found', notFound),
    renderSection('Regressions', regressions),
  ];

  if (regressions.length > 0) {
    sections.push(renderRegressionChecklist(regressions));
  }

  return sections.join('\n');
}

function renderSection(title: string, facts: ClassifiedFact[]): string {
  const body =
    facts.length === 0
      ? '_None_\n'
      : facts.map((f) => `- \`${f.name}\`: ${f.version} (source: ${f.source})\n`).join('');
  return `### ${title}\n${body}`;
}

function renderRegressionChecklist(regressions: ClassifiedFact[]): string {
  const items = regressions
    .map((f) => `- [ ] \`${f.name}\`: decide — keep stale value / replace with Not Found / remove\n`)
    .join('');
  return `### Reviewer Checklist (Regressions)\n${items}`;
}
