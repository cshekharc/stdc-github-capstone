import { HumanReviewGate, formatDraft } from '../src/humanReviewGate';
import { ClassifiedFact } from '../src/factValidator';

describe('formatDraft', () => {
  it('groups facts into labeled Additions / Not Found / Regressions sections', () => {
    const facts: ClassifiedFact[] = [
      { name: 'lodash', version: '4.17.21', source: 'package.json', status: 'verified' },
      { name: 'flask', version: 'NOT_FOUND', source: 'package.json, llm', status: 'not_found' },
      { name: 'left-pad', version: '1.3.0', source: 'fact-history', status: 'regression' },
    ];

    const draft = formatDraft(facts);

    expect(draft).toContain('### Additions');
    expect(draft).toContain('`lodash`: 4.17.21 (source: package.json)');
    expect(draft).toContain('### Not Found');
    expect(draft).toContain('`flask`: NOT_FOUND (source: package.json, llm)');
    expect(draft).toContain('### Regressions');
    expect(draft).toContain('`left-pad`: 1.3.0 (source: fact-history)');
  });

  it('renders "_None_" for empty categories', () => {
    const draft = formatDraft([]);

    const noneCount = (draft.match(/_None_/g) ?? []).length;
    expect(noneCount).toBe(3);
  });

  it('appends a reviewer checklist with one checkbox per regression', () => {
    const facts: ClassifiedFact[] = [
      { name: 'left-pad', version: '1.3.0', source: 'fact-history', status: 'regression' },
      { name: 'moment', version: '2.29.4', source: 'fact-history', status: 'regression' },
    ];

    const draft = formatDraft(facts);

    expect(draft).toContain('### Reviewer Checklist (Regressions)');
    expect(draft).toContain('- [ ] `left-pad`');
    expect(draft).toContain('- [ ] `moment`');
  });

  it('does not append a checklist when there are no regressions', () => {
    const facts: ClassifiedFact[] = [
      { name: 'lodash', version: '4.17.21', source: 'package.json', status: 'verified' },
    ];

    const draft = formatDraft(facts);

    expect(draft).not.toContain('Reviewer Checklist');
  });
});

describe('HumanReviewGate.openReviewPr', () => {
  it('opens a PR with the run-scoped title/branch and the labeled draft body', async () => {
    const createPullRequest = jest.fn().mockResolvedValue({ url: 'https://github.com/acme/widgets/pull/42', number: 42 });
    const gate = new HumanReviewGate({ createPullRequest });
    const facts: ClassifiedFact[] = [
      { name: 'lodash', version: '4.17.21', source: 'package.json', status: 'verified' },
    ];

    const result = await gate.openReviewPr('acme', 'widgets', 'run-123', facts);

    expect(result).toEqual({ url: 'https://github.com/acme/widgets/pull/42', number: 42 });
    expect(createPullRequest).toHaveBeenCalledWith({
      owner: 'acme',
      repo: 'widgets',
      title: 'Doc sync review: run run-123',
      head: 'doc-sync/run-123',
      base: 'main',
      body: expect.stringContaining('### Additions'),
    });
  });

  it('uses the provided base branch instead of main when given', async () => {
    const createPullRequest = jest.fn().mockResolvedValue({ url: 'url', number: 1 });
    const gate = new HumanReviewGate({ createPullRequest });

    await gate.openReviewPr('acme', 'widgets', 'run-456', [], 'develop');

    expect(createPullRequest).toHaveBeenCalledWith(expect.objectContaining({ base: 'develop' }));
  });

  it('retries on a 429 rate-limit response and succeeds', async () => {
    const rateLimitError = Object.assign(new Error('rate limited'), { status: 429 });
    const createPullRequest = jest
      .fn()
      .mockRejectedValueOnce(rateLimitError)
      .mockResolvedValue({ url: 'https://github.com/acme/widgets/pull/7', number: 7 });
    const gate = new HumanReviewGate({ createPullRequest }, { maxAttempts: 3, baseDelayMs: 0 });

    const result = await gate.openReviewPr('acme', 'widgets', 'run-789', []);

    expect(result).toEqual({ url: 'https://github.com/acme/widgets/pull/7', number: 7 });
    expect(createPullRequest).toHaveBeenCalledTimes(2);
  });

  it('throws after exhausting retries on persistent rate limiting', async () => {
    const rateLimitError = Object.assign(new Error('rate limited'), { status: 429 });
    const createPullRequest = jest.fn().mockRejectedValue(rateLimitError);
    const gate = new HumanReviewGate({ createPullRequest }, { maxAttempts: 2, baseDelayMs: 0 });

    await expect(gate.openReviewPr('acme', 'widgets', 'run-999', [])).rejects.toThrow(
      'Rate limit exhausted opening review PR after 2 attempts',
    );
  });
});
