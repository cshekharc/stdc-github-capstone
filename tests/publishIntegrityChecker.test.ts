import { PublishIntegrityChecker } from '../src/publishIntegrityChecker';
import { MergedSection } from '../src/sectionMerger';
import { ClassifiedFact } from '../src/factValidator';

describe('PublishIntegrityChecker', () => {
  const checker = new PublishIntegrityChecker();

  it('passes when every fact is correctly represented in the merged content', () => {
    const sections: MergedSection[] = [
      { id: 'deps', heading: 'Dependencies', contentXhtml: '<p>lodash: 4.17.21</p>', changed: true },
    ];
    const facts: Record<string, ClassifiedFact[]> = {
      deps: [{ name: 'lodash', version: '4.17.21', source: 'package.json', status: 'verified' }],
    };

    expect(checker.check(sections, facts)).toEqual({ passed: true, violations: [] });
  });

  it('fails when a Not Found marker was lost during merge', () => {
    const sections: MergedSection[] = [
      { id: 'deps', heading: 'Dependencies', contentXhtml: '<p>flask: 2.3.0</p>', changed: true },
    ];
    const facts: Record<string, ClassifiedFact[]> = {
      deps: [{ name: 'flask', version: 'NOT_FOUND', source: 'package.json, llm', status: 'not_found' }],
    };

    const result = checker.check(sections, facts);

    expect(result.passed).toBe(false);
    expect(result.violations).toEqual([
      'Section "deps": Not Found marker missing for fact "flask"',
    ]);
  });

  it('fails when a verified fact value is missing from the merged content', () => {
    const sections: MergedSection[] = [
      { id: 'deps', heading: 'Dependencies', contentXhtml: '<p>no facts here</p>', changed: true },
    ];
    const facts: Record<string, ClassifiedFact[]> = {
      deps: [{ name: 'lodash', version: '4.17.21', source: 'package.json', status: 'verified' }],
    };

    const result = checker.check(sections, facts);

    expect(result.passed).toBe(false);
    expect(result.violations[0]).toContain('verified fact "lodash"');
  });

  it('collects multiple violations across sections', () => {
    const sections: MergedSection[] = [
      { id: 'deps', heading: 'Dependencies', contentXhtml: '<p>nothing</p>', changed: true },
      { id: 'endpoints', heading: 'Endpoints', contentXhtml: '<p>nothing</p>', changed: true },
    ];
    const facts: Record<string, ClassifiedFact[]> = {
      deps: [{ name: 'lodash', version: '4.17.21', source: 'package.json', status: 'verified' }],
      endpoints: [{ name: 'count', version: 'NOT_FOUND', source: 'llm', status: 'not_found' }],
    };

    const result = checker.check(sections, facts);

    expect(result.passed).toBe(false);
    expect(result.violations).toHaveLength(2);
  });

  it('passes trivially when there are no facts to check', () => {
    const sections: MergedSection[] = [
      { id: 'overview', heading: 'Overview', contentXhtml: '<p>hello</p>', changed: false },
    ];

    expect(checker.check(sections, {})).toEqual({ passed: true, violations: [] });
  });
});
