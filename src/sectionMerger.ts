import { TemplateSection } from './templateIngestionService';
import { ClassifiedFact } from './factValidator';

export interface MergedSection {
  id: string;
  heading: string;
  contentXhtml: string;
  changed: boolean;
}

const FACTS_MARKER_START = '<!-- doc-sync:facts:start -->';
const FACTS_MARKER_END = '<!-- doc-sync:facts:end -->';

// Maps approved facts into their template sections, replacing only the
// doc-sync-managed facts block and leaving the rest of the section untouched.
export class SectionMerger {
  merge(sections: TemplateSection[], factsBySection: Record<string, ClassifiedFact[]>): MergedSection[] {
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

function renderFactsBlock(facts: ClassifiedFact[]): string {
  if (facts.length === 0) {
    return `${FACTS_MARKER_START}${FACTS_MARKER_END}`;
  }
  const items = facts
    .map((f) => `<li><code>${f.name}</code>: ${f.version === 'NOT_FOUND' ? 'Not Found' : f.version}</li>`)
    .join('');
  return `${FACTS_MARKER_START}<ul>${items}</ul>${FACTS_MARKER_END}`;
}

function replaceFactsBlock(contentXhtml: string, factsBlock: string): string {
  const markerRegex = buildMarkerRegex();
  if (markerRegex.test(contentXhtml)) {
    return contentXhtml.replace(markerRegex, factsBlock);
  }
  return `${contentXhtml}\n${factsBlock}`;
}

function buildMarkerRegex(): RegExp {
  return new RegExp(`${escapeRegExp(FACTS_MARKER_START)}[\\s\\S]*?${escapeRegExp(FACTS_MARKER_END)}`);
}

function escapeRegExp(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}
