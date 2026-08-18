import { StaticAnalyzer } from '../src/staticAnalyzer';

describe('StaticAnalyzer.analyzeDependencies', () => {
  const analyzer = new StaticAnalyzer();

  it('extracts dependencies and devDependencies from package.json', () => {
    const files = [
      {
        path: 'package.json',
        content: JSON.stringify({
          dependencies: { lodash: '^4.17.21' },
          devDependencies: { jest: '~29.7.0' },
        }),
      },
    ];

    const facts = analyzer.analyzeDependencies(files);

    expect(facts).toEqual(
      expect.arrayContaining([
        { name: 'lodash', version: '^4.17.21', source: 'package.json' },
        { name: 'jest', version: '~29.7.0', source: 'package.json' },
      ]),
    );
    expect(facts).toHaveLength(2);
  });

  it('extracts pinned versions from requirements.txt, skipping comments/blank lines', () => {
    const files = [
      {
        path: 'requirements.txt',
        content: '# comment\n\nflask==2.3.0\nrequests>=2.31.0\n',
      },
    ];

    const facts = analyzer.analyzeDependencies(files);

    expect(facts).toEqual([
      { name: 'flask', version: '2.3.0', source: 'requirements.txt' },
      { name: 'requests', version: '2.31.0', source: 'requirements.txt' },
    ]);
  });

  it('skips unpinned requirements.txt lines with no version specifier', () => {
    const files = [{ path: 'requirements.txt', content: 'flask\nrequests==2.31.0\n' }];

    const facts = analyzer.analyzeDependencies(files);

    expect(facts).toEqual([{ name: 'requests', version: '2.31.0', source: 'requirements.txt' }]);
  });

  it('returns an empty array for malformed package.json instead of throwing', () => {
    const files = [{ path: 'package.json', content: '{ not valid json' }];

    expect(() => analyzer.analyzeDependencies(files)).not.toThrow();
    expect(analyzer.analyzeDependencies(files)).toEqual([]);
  });

  it('ignores files that are not recognized manifests', () => {
    const files = [{ path: 'README.md', content: '# Hello' }];

    expect(analyzer.analyzeDependencies(files)).toEqual([]);
  });
});
