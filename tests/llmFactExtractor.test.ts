import { LLMFactExtractor, LLMClient } from '../src/llmFactExtractor';
import { ScannedFile } from '../src/repositoryScanner';

function makeClient(response: string): LLMClient {
  return { complete: jest.fn().mockResolvedValue(response) };
}

describe('LLMFactExtractor', () => {
  it('returns an empty array without calling the LLM when there are no files', async () => {
    const client = makeClient('[]');
    const extractor = new LLMFactExtractor(client);

    const facts = await extractor.extractDependencyFacts([]);

    expect(facts).toEqual([]);
    expect(client.complete).not.toHaveBeenCalled();
  });

  it('parses a valid JSON array response into dependency facts', async () => {
    const files: ScannedFile[] = [{ path: 'setup.py', content: "install_requires=['flask==2.3.0']" }];
    const client = makeClient(
      JSON.stringify([{ name: 'flask', version: '2.3.0', source: 'setup.py' }]),
    );
    const extractor = new LLMFactExtractor(client);

    const facts = await extractor.extractDependencyFacts(files);

    expect(facts).toEqual([{ name: 'flask', version: '2.3.0', source: 'setup.py' }]);
    expect(client.complete).toHaveBeenCalledWith(expect.stringContaining('setup.py'));
  });

  it('returns an empty array for malformed (non-JSON) LLM output', async () => {
    const files: ScannedFile[] = [{ path: 'setup.py', content: 'not relevant' }];
    const client = makeClient('this is not json');
    const extractor = new LLMFactExtractor(client);

    await expect(extractor.extractDependencyFacts(files)).resolves.toEqual([]);
  });

  it('filters out malformed entries and non-array responses', async () => {
    const files: ScannedFile[] = [{ path: 'setup.py', content: 'x' }];
    const client = makeClient(JSON.stringify({ notAnArray: true }));
    const extractor = new LLMFactExtractor(client);

    await expect(extractor.extractDependencyFacts(files)).resolves.toEqual([]);
  });

  it('returns an empty array when the LLM API throws (graceful degradation)', async () => {
    const files: ScannedFile[] = [{ path: 'setup.py', content: 'x' }];
    const client: LLMClient = { complete: jest.fn().mockRejectedValue(new Error('LLM API unavailable')) };
    const extractor = new LLMFactExtractor(client);

    await expect(extractor.extractDependencyFacts(files)).resolves.toEqual([]);
  });

  it('filters individual entries missing required fields', async () => {
    const files: ScannedFile[] = [{ path: 'setup.py', content: 'x' }];
    const client = makeClient(
      JSON.stringify([
        { name: 'flask', version: '2.3.0', source: 'setup.py' },
        { name: 'incomplete-entry' },
      ]),
    );
    const extractor = new LLMFactExtractor(client);

    const facts = await extractor.extractDependencyFacts(files);

    expect(facts).toEqual([{ name: 'flask', version: '2.3.0', source: 'setup.py' }]);
  });
});
