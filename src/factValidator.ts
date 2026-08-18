import { FactHistoryStore } from './factHistoryStore';
import { DependencyFact } from './staticAnalyzer';

export type FactStatus = 'verified' | 'not_found' | 'regression';

export interface ClassifiedFact {
  name: string;
  version: string;
  source: string;
  status: FactStatus;
}

const NOT_FOUND = 'NOT_FOUND';

// Merges static + LLM facts, and diffs against Fact History Store to detect
// regressions (a previously-published fact whose source has disappeared).
export class FactValidator {
  constructor(private readonly historyStore: Pick<FactHistoryStore, 'getLastPublishedFacts'>) {}

  validate(sectionId: string, staticFacts: DependencyFact[], llmFacts: DependencyFact[]): ClassifiedFact[] {
    const classified = mergeAndClassify(staticFacts, llmFacts);
    const currentNames = new Set(classified.map((f) => f.name));

    const previous = this.historyStore.getLastPublishedFacts(sectionId);
    const previousFacts = (previous?.facts as Record<string, string>) ?? {};

    for (const [name, version] of Object.entries(previousFacts)) {
      if (!currentNames.has(name)) {
        classified.push({ name, version, source: 'fact-history', status: 'regression' });
      }
    }

    return classified;
  }
}

// Static and LLM extraction agreeing on a name/version is verified. When they
// disagree, per Strict Fact Mode we don't guess which source is right — the
// fact is tagged Not Found rather than asserting either value.
function mergeAndClassify(staticFacts: DependencyFact[], llmFacts: DependencyFact[]): ClassifiedFact[] {
  const byName = new Map<string, DependencyFact[]>();
  for (const fact of [...staticFacts, ...llmFacts]) {
    byName.set(fact.name, [...(byName.get(fact.name) ?? []), fact]);
  }

  const results: ClassifiedFact[] = [];
  for (const [name, facts] of byName) {
    const uniqueVersions = new Set(facts.map((f) => f.version));
    if (uniqueVersions.size > 1) {
      results.push({
        name,
        version: NOT_FOUND,
        source: facts.map((f) => f.source).join(', '),
        status: 'not_found',
      });
    } else {
      results.push({ ...facts[0], status: 'verified' });
    }
  }
  return results;
}
