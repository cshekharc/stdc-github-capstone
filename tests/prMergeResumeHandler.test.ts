import { PrMergeResumeHandler, PullRequestMergedPayload } from '../src/prMergeResumeHandler';

function payload(overrides: Partial<PullRequestMergedPayload> = {}): PullRequestMergedPayload {
  return {
    action: 'closed',
    pull_request: { merged: true, head: { ref: 'doc-sync/run-123' } },
    ...overrides,
  };
}

describe('PrMergeResumeHandler', () => {
  it('resumes the run when a doc-sync PR is merged', () => {
    const transition = jest.fn();
    const handler = new PrMergeResumeHandler({ transition });

    const result = handler.handle(payload());

    expect(result).toEqual({ resumed: true, runId: 'run-123' });
    expect(transition).toHaveBeenCalledWith('run-123', 'in_progress');
  });

  it('does not resume when the PR is closed without merging', () => {
    const transition = jest.fn();
    const handler = new PrMergeResumeHandler({ transition });

    const result = handler.handle(payload({ pull_request: { merged: false, head: { ref: 'doc-sync/run-123' } } }));

    expect(result.resumed).toBe(false);
    expect(transition).not.toHaveBeenCalled();
  });

  it('ignores actions other than closed', () => {
    const transition = jest.fn();
    const handler = new PrMergeResumeHandler({ transition });

    const result = handler.handle(payload({ action: 'opened' }));

    expect(result.resumed).toBe(false);
    expect(transition).not.toHaveBeenCalled();
  });

  it('ignores a merged PR whose branch is not a doc-sync review branch', () => {
    const transition = jest.fn();
    const handler = new PrMergeResumeHandler({ transition });

    const result = handler.handle(payload({ pull_request: { merged: true, head: { ref: 'feature/unrelated' } } }));

    expect(result.resumed).toBe(false);
    expect(transition).not.toHaveBeenCalled();
  });
});
