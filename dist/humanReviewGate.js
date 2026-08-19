"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.HumanReviewGate = void 0;
exports.formatDraft = formatDraft;
const retry_1 = require("./retry");
// Opens a GitHub PR with the classified draft, labeled into Additions / Not
// Found / Regressions, for the human reviewer required before publish.
class HumanReviewGate {
    prCreator;
    retry;
    constructor(prCreator, retryOptions = {}) {
        this.prCreator = prCreator;
        this.retry = (0, retry_1.resolveRetryOptions)(retryOptions);
    }
    async openReviewPr(owner, repo, runId, facts, base = 'main') {
        return (0, retry_1.withRetry)(() => this.prCreator.createPullRequest({
            owner,
            repo,
            title: `Doc sync review: run ${runId}`,
            head: `doc-sync/${runId}`,
            base,
            body: formatDraft(facts),
        }), this.retry, classifyPrError);
    }
}
exports.HumanReviewGate = HumanReviewGate;
function classifyPrError(error, attempt, maxAttempts) {
    const status = error.status;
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
function formatDraft(facts) {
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
function renderSection(title, facts) {
    const body = facts.length === 0
        ? '_None_\n'
        : facts.map((f) => `- \`${f.name}\`: ${f.version} (source: ${f.source})\n`).join('');
    return `### ${title}\n${body}`;
}
function renderRegressionChecklist(regressions) {
    const items = regressions
        .map((f) => `- [ ] \`${f.name}\`: decide — keep stale value / replace with Not Found / remove\n`)
        .join('');
    return `### Reviewer Checklist (Regressions)\n${items}`;
}
//# sourceMappingURL=humanReviewGate.js.map