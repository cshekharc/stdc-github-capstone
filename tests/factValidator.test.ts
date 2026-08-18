import { FactValidator } from '../src/factValidator';

describe('FactValidator', () => {
  it('marks disjoint static and LLM facts as verified', () => {
    const historyStore = { getLastPublishedFacts: jest.fn().mockReturnValue(undefined) };
    const validator = new FactValidator(historyStore);

    const result = validator.validate(
      'deps',
      [{ name: 'lodash', version: '4.17.21', source: 'package.json' }],
      [{ name: 'flask', version: '2.3.0', source: 'setup.py' }],
    );

    expect(result).toEqual(
      expect.arrayContaining([
        { name: 'lodash', version: '4.17.21', source: 'package.json', status: 'verified' },
        { name: 'flask', version: '2.3.0', source: 'setup.py', status: 'verified' },
      ]),
    );
  });

  it('tags a fact as not_found when static and LLM disagree on version', () => {
    const historyStore = { getLastPublishedFacts: jest.fn().mockReturnValue(undefined) };
    const validator = new FactValidator(historyStore);

    const result = validator.validate(
      'deps',
      [{ name: 'lodash', version: '4.17.21', source: 'package.json' }],
      [{ name: 'lodash', version: '4.17.20', source: 'llm' }],
    );

    expect(result).toEqual([
      { name: 'lodash', version: 'NOT_FOUND', source: 'package.json, llm', status: 'not_found' },
    ]);
  });

  it('flags a regression when a previously published fact is missing from the current scan', () => {
    const historyStore = {
      getLastPublishedFacts: jest.fn().mockReturnValue({
        sectionId: 'deps',
        facts: { 'left-pad': '1.3.0' },
        publishedAt: '2026-01-01T00:00:00.000Z',
      }),
    };
    const validator = new FactValidator(historyStore);

    const result = validator.validate('deps', [], []);

    expect(result).toEqual([
      { name: 'left-pad', version: '1.3.0', source: 'fact-history', status: 'regression' },
    ]);
  });

  it('does not flag a regression when the fact is still present in the current scan', () => {
    const historyStore = {
      getLastPublishedFacts: jest.fn().mockReturnValue({
        sectionId: 'deps',
        facts: { lodash: '4.17.21' },
        publishedAt: '2026-01-01T00:00:00.000Z',
      }),
    };
    const validator = new FactValidator(historyStore);

    const result = validator.validate(
      'deps',
      [{ name: 'lodash', version: '4.17.21', source: 'package.json' }],
      [],
    );

    expect(result).toEqual([
      { name: 'lodash', version: '4.17.21', source: 'package.json', status: 'verified' },
    ]);
  });

  it('produces no regressions when there is no history for the section', () => {
    const historyStore = { getLastPublishedFacts: jest.fn().mockReturnValue(undefined) };
    const validator = new FactValidator(historyStore);

    const result = validator.validate(
      'deps',
      [{ name: 'lodash', version: '4.17.21', source: 'package.json' }],
      [],
    );

    expect(result.filter((f) => f.status === 'regression')).toEqual([]);
  });
});
