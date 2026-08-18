import { MergedSection } from './sectionMerger';
import { ClassifiedFact } from './factValidator';

export interface IntegrityCheckResult {
  passed: boolean;
  violations: string[];
}

// Independent, second-pass check (separate from Fact Validator) that runs
// after Section Merger, before publish: a merge-stage defect must not be able
// to silently launder a Not Found marker into an unmarked claim.
export class PublishIntegrityChecker {
  check(sections: MergedSection[], factsBySection: Record<string, ClassifiedFact[]>): IntegrityCheckResult {
    const violations: string[] = [];

    for (const section of sections) {
      const facts = factsBySection[section.id] ?? [];
      for (const fact of facts) {
        if (fact.status === 'not_found' && !section.contentXhtml.includes('Not Found')) {
          violations.push(`Section "${section.id}": Not Found marker missing for fact "${fact.name}"`);
        }
        if (fact.status === 'verified' && !section.contentXhtml.includes(fact.version)) {
          violations.push(
            `Section "${section.id}": verified fact "${fact.name}" value "${fact.version}" not present in merged content`,
          );
        }
      }
    }

    return { passed: violations.length === 0, violations };
  }
}
