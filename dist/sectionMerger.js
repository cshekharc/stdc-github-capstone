"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.SectionMerger = void 0;
const FACTS_MARKER_START = '<!-- doc-sync:facts:start -->';
const FACTS_MARKER_END = '<!-- doc-sync:facts:end -->';
// Maps approved facts into their template sections, replacing only the
// doc-sync-managed facts block and leaving the rest of the section untouched.
class SectionMerger {
    merge(sections, factsBySection) {
        return sections.map((section) => {
            const facts = factsBySection[section.id] ?? [];
            const newContent = replaceFactsBlock(section.contentXhtml, renderFactsBlock(facts));
            return {
                id: section.id,
                heading: section.heading,
                contentXhtml: newContent,
                changed: newContent !== section.contentXhtml,
            };
        });
    }
}
exports.SectionMerger = SectionMerger;
function renderFactsBlock(facts) {
    if (facts.length === 0) {
        return `${FACTS_MARKER_START}${FACTS_MARKER_END}`;
    }
    const items = facts
        .map((f) => `<li><code>${f.name}</code>: ${f.version === 'NOT_FOUND' ? 'Not Found' : f.version}</li>`)
        .join('');
    return `${FACTS_MARKER_START}<ul>${items}</ul>${FACTS_MARKER_END}`;
}
function replaceFactsBlock(contentXhtml, factsBlock) {
    const markerRegex = buildMarkerRegex();
    if (markerRegex.test(contentXhtml)) {
        return contentXhtml.replace(markerRegex, factsBlock);
    }
    return `${contentXhtml}\n${factsBlock}`;
}
function buildMarkerRegex() {
    return new RegExp(`${escapeRegExp(FACTS_MARKER_START)}[\\s\\S]*?${escapeRegExp(FACTS_MARKER_END)}`);
}
function escapeRegExp(str) {
    return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}
//# sourceMappingURL=sectionMerger.js.map