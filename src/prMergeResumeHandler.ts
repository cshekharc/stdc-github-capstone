import { PipelineOrchestrator } from './orchestrator';

export interface PullRequestMergedPayload {
  action: string;
  pull_request: {
    merged: boolean;
    head: { ref: string };
  };
}

export interface ResumeResult {
  resumed: boolean;
  runId?: string;
  reason?: string;
}

const BRANCH_PREFIX = 'doc-sync/';

// Resumes the paused Orchestrator run when its review PR is merged.
export class PrMergeResumeHandler {
  constructor(private readonly orchestrator: Pick<PipelineOrchestrator, 'transition'>) {}

  handle(payload: PullRequestMergedPayload): ResumeResult {
    if (payload.action !== 'closed') {
      return { resumed: false, reason: `Ignored PR action: ${payload.action}` };
    }
    if (!payload.pull_request.merged) {
      return { resumed: false, reason: 'PR was closed without merging' };
    }

    const head = payload.pull_request.head.ref;
    if (!head.startsWith(BRANCH_PREFIX)) {
      return { resumed: false, reason: `Branch "${head}" is not a doc-sync review branch` };
    }

    const runId = head.slice(BRANCH_PREFIX.length);
    this.orchestrator.transition(runId, 'in_progress');
    return { resumed: true, runId };
  }
}
