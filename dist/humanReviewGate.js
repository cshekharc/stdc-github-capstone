"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.HumanReviewGate = void 0;
exports.formatDraft = formatDraft;
// Opens a GitHub PR with the classified draft, labeled into Additions / Not
// Found / Regressions, for the human reviewer required before publish.
class HumanReviewGate {
    prCreator;
    constructor(prCreator) {
        this.prCreator = prCreator;
    }
    async openReviewPr(owner, repo, runId, facts, base = 'main') {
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
exports.HumanReviewGate = HumanReviewGate;
function formatDraft(facts) {
    const additions = facts.filter((f) => f.status === 'verified');
    const notFound = facts.filter((f) => f.status === 'not_found');
    const regressions = facts.filter((f) => f.status === 'regression');
    return [
        renderSection('Additions', additions),
        renderSection('Not Found', notFound),
        renderSection('Regressions', regressions),
    ].join('\n');
}
function renderSection(title, facts) {
    const body = facts.length === 0
        ? '_None_\n'
        : facts.map((f) => `- \`${f.name}\`: ${f.version} (source: ${f.source})\n`).join('');
    return `### ${title}\n${body}`;
}
//# sourceMappingURL=humanReviewGate.js.map