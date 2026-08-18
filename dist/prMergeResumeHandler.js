"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.PrMergeResumeHandler = void 0;
const BRANCH_PREFIX = 'doc-sync/';
// Resumes the paused Orchestrator run when its review PR is merged.
class PrMergeResumeHandler {
    orchestrator;
    constructor(orchestrator) {
        this.orchestrator = orchestrator;
    }
    handle(payload) {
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
exports.PrMergeResumeHandler = PrMergeResumeHandler;
//# sourceMappingURL=prMergeResumeHandler.js.map