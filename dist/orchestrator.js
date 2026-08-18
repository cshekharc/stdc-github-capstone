"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.PipelineOrchestrator = exports.InvalidTransitionError = void 0;
const RESUMABLE_STATUSES = ['in_progress', 'pending_review'];
// Valid stage transitions per architecture.md; anything else is rejected.
const ALLOWED_TRANSITIONS = {
    in_progress: ['pending_review', 'completed', 'failed'],
    pending_review: ['in_progress', 'failed'],
    completed: [],
    failed: [],
};
class InvalidTransitionError extends Error {
    constructor(from, to) {
        super(`Invalid run state transition: ${from} -> ${to}`);
        this.name = 'InvalidTransitionError';
    }
}
exports.InvalidTransitionError = InvalidTransitionError;
class PipelineOrchestrator {
    store;
    constructor(store) {
        this.store = store;
    }
    startRun(id, data = {}) {
        return this.store.createRun(id, 'in_progress', data);
    }
    transition(id, to, data) {
        const current = this.store.getRun(id);
        if (!current) {
            throw new Error(`Cannot transition unknown run: ${id}`);
        }
        if (!ALLOWED_TRANSITIONS[current.status].includes(to)) {
            throw new InvalidTransitionError(current.status, to);
        }
        return this.store.updateRunStatus(id, to, data);
    }
    resumeIncompleteRuns() {
        const runs = RESUMABLE_STATUSES.flatMap((status) => this.store.listRunsByStatus(status));
        return runs.sort((a, b) => a.createdAt.localeCompare(b.createdAt));
    }
}
exports.PipelineOrchestrator = PipelineOrchestrator;
//# sourceMappingURL=orchestrator.js.map