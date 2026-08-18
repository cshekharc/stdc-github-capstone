import { RunStateStore, RunRecord, RunStatus } from './runStateStore';

const RESUMABLE_STATUSES = ['in_progress', 'pending_review'] as const;

// Valid stage transitions per architecture.md; anything else is rejected.
const ALLOWED_TRANSITIONS: Record<RunStatus, RunStatus[]> = {
  in_progress: ['pending_review', 'completed', 'failed'],
  pending_review: ['in_progress', 'failed'],
  completed: [],
  failed: [],
};

export class InvalidTransitionError extends Error {
  constructor(from: RunStatus, to: RunStatus) {
    super(`Invalid run state transition: ${from} -> ${to}`);
    this.name = 'InvalidTransitionError';
  }
}

export class PipelineOrchestrator {
  constructor(private readonly store: RunStateStore) {}

  startRun(id: string, data: Record<string, unknown> = {}): RunRecord {
    return this.store.createRun(id, 'in_progress', data);
  }

  transition(id: string, to: RunStatus, data?: Record<string, unknown>): RunRecord {
    const current = this.store.getRun(id);
    if (!current) {
      throw new Error(`Cannot transition unknown run: ${id}`);
    }

    if (!ALLOWED_TRANSITIONS[current.status].includes(to)) {
      throw new InvalidTransitionError(current.status, to);
    }

    return this.store.updateRunStatus(id, to, data);
  }

  resumeIncompleteRuns(): RunRecord[] {
    const runs = RESUMABLE_STATUSES.flatMap((status) => this.store.listRunsByStatus(status));
    return runs.sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  }
}
