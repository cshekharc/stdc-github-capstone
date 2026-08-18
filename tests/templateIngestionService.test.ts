import { TemplateIngestionService } from '../src/templateIngestionService';

describe('TemplateIngestionService', () => {
  it('splits storage XHTML into sections at each h1/h2 heading', async () => {
    const getPage = jest.fn().mockResolvedValue({
      id: '123',
      title: 'Template',
      version: 1,
      storageValue:
        '<h1>Overview</h1><p>Intro text</p><h2>Dependencies</h2><p>Dep list</p>',
    });

    const service = new TemplateIngestionService({ getPage });
    const sections = await service.ingestTemplate('123');

    expect(sections).toEqual([
      { id: 'overview', heading: 'Overview', contentXhtml: '<p>Intro text</p>' },
      { id: 'dependencies', heading: 'Dependencies', contentXhtml: '<p>Dep list</p>' },
    ]);
    expect(getPage).toHaveBeenCalledWith('123');
  });

  it('returns an empty array when the page has no headings', async () => {
    const getPage = jest.fn().mockResolvedValue({
      id: '123',
      title: 'Template',
      version: 1,
      storageValue: '<p>No headings here</p>',
    });

    const service = new TemplateIngestionService({ getPage });
    const sections = await service.ingestTemplate('123');

    expect(sections).toEqual([]);
  });

  it('slugifies headings with punctuation/spacing into a clean id', async () => {
    const getPage = jest.fn().mockResolvedValue({
      id: '123',
      title: 'Template',
      version: 1,
      storageValue: '<h2>API Endpoints & Config!</h2><p>content</p>',
    });

    const service = new TemplateIngestionService({ getPage });
    const sections = await service.ingestTemplate('123');

    expect(sections[0].id).toBe('api-endpoints-config');
  });
});
