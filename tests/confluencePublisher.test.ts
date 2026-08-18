import { ConfluencePublisher, ConfluencePublishError } from '../src/confluencePublisher';
import { MergedSection } from '../src/sectionMerger';
import { ClassifiedFact } from '../src/factValidator';

const NO_DELAY_RETRY = { baseDelayMs: 0, sleepFn: async () => undefined };

function apiError(kind: 'auth_error' | 'rate_limited', status: number): Error & { kind: string; status: number } {
  const error = new Error(kind) as Error & { kind: string; status: number };
  error.kind = kind;
  error.status = status;
  return error;
}

const unchangedSections: MergedSection[] = [
  { id: 'overview', heading: 'Overview', contentXhtml: '<p>Hi</p>', changed: false },
];

const changedSections: MergedSection[] = [
  { id: 'deps', heading: 'Dependencies', contentXhtml: '<p>lodash: 4.17.21</p>', changed: true },
];

describe('ConfluencePublisher.publish', () => {
  it('skips publishing entirely when no sections changed', async () => {
    const getPage = jest.fn();
    const updatePage = jest.fn();
    const publisher = new ConfluencePublisher({ getPage, updatePage });

    const result = await publisher.publish('123', unchangedSections);

    expect(result).toEqual({ published: false });
    expect(getPage).not.toHaveBeenCalled();
    expect(updatePage).not.toHaveBeenCalled();
  });

  it('publishes the assembled body once when a section changed', async () => {
    const getPage = jest.fn().mockResolvedValue({ id: '123', title: 'Page', version: 3, storageValue: '' });
    const updatePage = jest.fn().mockResolvedValue(undefined);
    const publisher = new ConfluencePublisher({ getPage, updatePage });

    const result = await publisher.publish('123', changedSections);

    expect(result).toEqual({ published: true });
    expect(updatePage).toHaveBeenCalledWith(
      '123',
      'Page',
      expect.stringContaining('<h2>Dependencies</h2><p>lodash: 4.17.21</p>'),
      4,
    );
  });

  it('retries on rate limiting and succeeds', async () => {
    const getPage = jest.fn().mockResolvedValue({ id: '123', title: 'Page', version: 1, storageValue: '' });
    const updatePage = jest
      .fn()
      .mockRejectedValueOnce(apiError('rate_limited', 429))
      .mockResolvedValueOnce(undefined);
    const publisher = new ConfluencePublisher({ getPage, updatePage }, undefined, NO_DELAY_RETRY);

    const result = await publisher.publish('123', changedSections);

    expect(result).toEqual({ published: true });
    expect(updatePage).toHaveBeenCalledTimes(2);
  });

  it('fails atomically with exhausted_retries after persistent rate limiting', async () => {
    const getPage = jest.fn().mockResolvedValue({ id: '123', title: 'Page', version: 1, storageValue: '' });
    const updatePage = jest.fn().mockRejectedValue(apiError('rate_limited', 429));
    const publisher = new ConfluencePublisher(
      { getPage, updatePage },
      undefined,
      { ...NO_DELAY_RETRY, maxAttempts: 3 },
    );

    await expect(publisher.publish('123', changedSections)).rejects.toMatchObject({
      kind: 'exhausted_retries',
    });
    expect(updatePage).toHaveBeenCalledTimes(3);
  });

  it('fails fast (no retry) with auth_error on a 401', async () => {
    const getPage = jest.fn().mockResolvedValue({ id: '123', title: 'Page', version: 1, storageValue: '' });
    const updatePage = jest.fn().mockRejectedValue(apiError('auth_error', 401));
    const publisher = new ConfluencePublisher({ getPage, updatePage }, undefined, NO_DELAY_RETRY);

    await expect(publisher.publish('123', changedSections)).rejects.toBeInstanceOf(ConfluencePublishError);
    expect(updatePage).toHaveBeenCalledTimes(1);
  });

  describe('write-back to Fact History Store', () => {
    const facts: Record<string, ClassifiedFact[]> = {
      deps: [
        { name: 'lodash', version: '4.17.21', source: 'package.json', status: 'verified' },
        { name: 'flask', version: 'NOT_FOUND', source: 'llm', status: 'not_found' },
      ],
    };

    it('records only verified facts for changed sections on success', async () => {
      const getPage = jest.fn().mockResolvedValue({ id: '123', title: 'Page', version: 1, storageValue: '' });
      const updatePage = jest.fn().mockResolvedValue(undefined);
      const recordPublishedFacts = jest.fn();
      const publisher = new ConfluencePublisher({ getPage, updatePage }, { recordPublishedFacts });

      await publisher.publish('123', changedSections, facts);

      expect(recordPublishedFacts).toHaveBeenCalledWith('deps', { lodash: '4.17.21' });
    });

    it('does not record facts for unchanged sections', async () => {
      const getPage = jest.fn().mockResolvedValue({ id: '123', title: 'Page', version: 1, storageValue: '' });
      const updatePage = jest.fn().mockResolvedValue(undefined);
      const recordPublishedFacts = jest.fn();
      const publisher = new ConfluencePublisher({ getPage, updatePage }, { recordPublishedFacts });

      await publisher.publish('123', [...changedSections, ...unchangedSections], {
        ...facts,
        overview: [{ name: 'ignored', version: '1', source: 'x', status: 'verified' }],
      });

      expect(recordPublishedFacts).toHaveBeenCalledTimes(1);
      expect(recordPublishedFacts).toHaveBeenCalledWith('deps', { lodash: '4.17.21' });
    });

    it('does not attempt write-back when no history store was provided', async () => {
      const getPage = jest.fn().mockResolvedValue({ id: '123', title: 'Page', version: 1, storageValue: '' });
      const updatePage = jest.fn().mockResolvedValue(undefined);
      const publisher = new ConfluencePublisher({ getPage, updatePage });

      await expect(publisher.publish('123', changedSections, facts)).resolves.toEqual({ published: true });
    });
  });
});
