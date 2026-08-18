import { ClassifiedFact } from './factValidator';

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
  constructor(private readonly prCreator: PullRequestCreator) {}

  async openReviewPr(
    owner: string,
    repo: string,
    runId: string,
    facts: ClassifiedFact[],
    base = 'main',
  ): Promise<{ url: string; number: number }> {
    return this.prCreator.createPullRequest({
      owner,
      repo,
      title: `Doc sync review: run ${runId}`,
      head: `doc-sync/${runId}`,
      base,
      body: formatDraft(facts),
    });
  }
}

export function formatDraft(facts: ClassifiedFact[]): string {
  const additions = facts.filter((f) => f.status === 'verified');
  const notFound = facts.filter((f) => f.status === 'not_found');
  const regressions = facts.filter((f) => f.status === 'regression');

  return [
    renderSection('Additions', additions),
    renderSection('Not Found', notFound),
    renderSection('Regressions', regressions),
  ].join('\n');
}

function renderSection(title: string, facts: ClassifiedFact[]): string {
  const body =
    facts.length === 0
      ? '_None_\n'
      : facts.map((f) => `- \`${f.name}\`: ${f.version} (source: ${f.source})\n`).join('');
  return `### ${title}\n${body}`;
}
