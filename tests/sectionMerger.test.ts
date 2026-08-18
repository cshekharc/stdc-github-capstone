import { SectionMerger } from '../src/sectionMerger';
import { TemplateSection } from '../src/templateIngestionService';
import { ClassifiedFact } from '../src/factValidator';

describe('SectionMerger', () => {
  const merger = new SectionMerger();

  it('appends a facts block to a section that has no existing marker', () => {
    const sections: TemplateSection[] = [{ id: 'deps', heading: 'Dependencies', contentXhtml: '<p>Intro</p>' }];
    const facts: ClassifiedFact[] = [
      { name: 'lodash', version: '4.17.21', source: 'package.json', status: 'verified' },
    ];

    const [merged] = merger.merge(sections, { deps: facts });

    expect(merged.changed).toBe(true);
    expect(merged.contentXhtml).toContain('<p>Intro</p>');
    expect(merged.contentXhtml).toContain('<code>lodash</code>: 4.17.21');
  });

  it('replaces an existing facts block rather than duplicating it', () => {
    const sections: TemplateSection[] = [
      {
        id: 'deps',
        heading: 'Dependencies',
        contentXhtml:
          '<p>Intro</p><!-- doc-sync:facts:start --><ul><li>old</li></ul><!-- doc-sync:facts:end -->',
      },
    ];
    const facts: ClassifiedFact[] = [
      { name: 'lodash', version: '4.17.22', source: 'package.json', status: 'verified' },
    ];

    const [merged] = merger.merge(sections, { deps: facts });

    expect(merged.contentXhtml).not.toContain('old');
    expect(merged.contentXhtml).toContain('4.17.22');
    expect((merged.contentXhtml.match(/doc-sync:facts:start/g) ?? []).length).toBe(1);
  });

  it('marks changed=false when re-merging identical facts produces identical content', () => {
    const sections: TemplateSection[] = [{ id: 'deps', heading: 'Dependencies', contentXhtml: '<p>Intro</p>' }];
    const facts: ClassifiedFact[] = [
      { name: 'lodash', version: '4.17.21', source: 'package.json', status: 'verified' },
    ];

    const [firstPass] = merger.merge(sections, { deps: facts });
    const [secondPass] = merger.merge([{ ...sections[0], contentXhtml: firstPass.contentXhtml }], { deps: facts });

    expect(secondPass.changed).toBe(false);
  });

  it('renders NOT_FOUND facts as literal "Not Found" text', () => {
    const sections: TemplateSection[] = [{ id: 'deps', heading: 'Dependencies', contentXhtml: '<p>Intro</p>' }];
    const facts: ClassifiedFact[] = [
      { name: 'flask', version: 'NOT_FOUND', source: 'package.json, llm', status: 'not_found' },
    ];

    const [merged] = merger.merge(sections, { deps: facts });

    expect(merged.contentXhtml).toContain('Not Found');
    expect(merged.contentXhtml).not.toContain('NOT_FOUND');
  });

  it('produces an empty facts block for a section with no associated facts', () => {
    const sections: TemplateSection[] = [{ id: 'overview', heading: 'Overview', contentXhtml: '<p>Intro</p>' }];

    const [merged] = merger.merge(sections, {});

    expect(merged.contentXhtml).toContain('doc-sync:facts:start');
    expect(merged.contentXhtml).toContain('doc-sync:facts:end');
  });
});
