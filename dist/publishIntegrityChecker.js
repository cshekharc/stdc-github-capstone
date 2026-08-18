"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.PublishIntegrityChecker = void 0;
// Independent, second-pass check (separate from Fact Validator) that runs
// after Section Merger, before publish: a merge-stage defect must not be able
// to silently launder a Not Found marker into an unmarked claim.
class PublishIntegrityChecker {
    check(sections, factsBySection) {
        const violations = [];
        for (const section of sections) {
            const facts = factsBySection[section.id] ?? [];
            for (const fact of facts) {
                if (fact.status === 'not_found' && !section.contentXhtml.includes('Not Found')) {
                    violations.push(`Section "${section.id}": Not Found marker missing for fact "${fact.name}"`);
                }
                if (fact.status === 'verified' && !section.contentXhtml.includes(fact.version)) {
                    violations.push(`Section "${section.id}": verified fact "${fact.name}" value "${fact.version}" not present in merged content`);
                }
            }
        }
        return { passed: violations.length === 0, violations };
    }
}
exports.PublishIntegrityChecker = PublishIntegrityChecker;
//# sourceMappingURL=publishIntegrityChecker.js.map