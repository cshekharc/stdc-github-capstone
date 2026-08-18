"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.FactValidator = void 0;
const NOT_FOUND = 'NOT_FOUND';
// Merges static + LLM facts, and diffs against Fact History Store to detect
// regressions (a previously-published fact whose source has disappeared).
class FactValidator {
    historyStore;
    constructor(historyStore) {
        this.historyStore = historyStore;
    }
    validate(sectionId, staticFacts, llmFacts) {
        const classified = mergeAndClassify(staticFacts, llmFacts);
        const currentNames = new Set(classified.map((f) => f.name));
        const previous = this.historyStore.getLastPublishedFacts(sectionId);
        const previousFacts = previous?.facts ?? {};
        for (const [name, version] of Object.entries(previousFacts)) {
            if (!currentNames.has(name)) {
                classified.push({ name, version, source: 'fact-history', status: 'regression' });
            }
        }
        return classified;
    }
}
exports.FactValidator = FactValidator;
// Static and LLM extraction agreeing on a name/version is verified. When they
// disagree, per Strict Fact Mode we don't guess which source is right — the
// fact is tagged Not Found rather than asserting either value.
function mergeAndClassify(staticFacts, llmFacts) {
    const byName = new Map();
    for (const fact of [...staticFacts, ...llmFacts]) {
        byName.set(fact.name, [...(byName.get(fact.name) ?? []), fact]);
    }
    const results = [];
    for (const [name, facts] of byName) {
        const uniqueVersions = new Set(facts.map((f) => f.version));
        if (uniqueVersions.size > 1) {
            results.push({
                name,
                version: NOT_FOUND,
                source: facts.map((f) => f.source).join(', '),
                status: 'not_found',
            });
        }
        else {
            results.push({ ...facts[0], status: 'verified' });
        }
    }
    return results;
}
//# sourceMappingURL=factValidator.js.map