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
});
