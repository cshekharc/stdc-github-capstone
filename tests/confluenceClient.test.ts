import { ConfluenceClient, ConfluenceApiError } from '../src/confluenceClient';

function fakeResponse(overrides: Partial<Response> & { jsonBody?: unknown }): Response {
  const { jsonBody, ...rest } = overrides;
  return {
    ok: true,
    status: 200,
    json: async () => jsonBody,
    ...rest,
  } as Response;
}

describe('ConfluenceClient', () => {
  it('throws when constructed without a token (CONFLUENCE_TOKEN not provisioned)', () => {
    expect(() => new ConfluenceClient('https://example.atlassian.net/wiki', '')).toThrow(
      'Confluence API token is required',
    );
  });

  it('fetches and maps a page from the storage-format API response', async () => {
    const fetchFn = jest.fn().mockResolvedValue(
      fakeResponse({
        jsonBody: {
          id: '123',
          title: 'My Page',
          version: { number: 4 },
          body: { storage: { value: '<h1>Overview</h1><p>Hi</p>' } },
        },
      }),
    );

    const client = new ConfluenceClient('https://example.atlassian.net/wiki', 'conf-token', fetchFn);
    const page = await client.getPage('123');

    expect(page).toEqual({
      id: '123',
      title: 'My Page',
      version: 4,
      storageValue: '<h1>Overview</h1><p>Hi</p>',
    });
    expect(fetchFn).toHaveBeenCalledWith(
      'https://example.atlassian.net/wiki/rest/api/content/123?expand=body.storage,version',
      { headers: { Authorization: 'Bearer conf-token' } },
    );
  });

  it('sends a PUT with the updated storage value and version on updatePage', async () => {
    const fetchFn = jest.fn().mockResolvedValue(fakeResponse({}));

    const client = new ConfluenceClient('https://example.atlassian.net/wiki', 'conf-token', fetchFn);
    await client.updatePage('123', 'My Page', '<p>Updated</p>', 5);

    expect(fetchFn).toHaveBeenCalledWith(
      'https://example.atlassian.net/wiki/rest/api/content/123',
      expect.objectContaining({
        method: 'PUT',
        headers: expect.objectContaining({ Authorization: 'Bearer conf-token' }),
      }),
    );
    const body = JSON.parse(fetchFn.mock.calls[0][1].body);
    expect(body).toMatchObject({
      id: '123',
      version: { number: 5 },
      body: { storage: { value: '<p>Updated</p>', representation: 'storage' } },
    });
  });

  it('throws ConfluenceApiError with kind auth_error on a 401 response', async () => {
    const fetchFn = jest.fn().mockResolvedValue(fakeResponse({ ok: false, status: 401 }));

    const client = new ConfluenceClient('https://example.atlassian.net/wiki', 'conf-token', fetchFn);

    await expect(client.getPage('123')).rejects.toMatchObject({
      kind: 'auth_error',
      status: 401,
    });
  });

  it('throws ConfluenceApiError with kind rate_limited on a 429 response', async () => {
    const fetchFn = jest.fn().mockResolvedValue(fakeResponse({ ok: false, status: 429 }));

    const client = new ConfluenceClient('https://example.atlassian.net/wiki', 'conf-token', fetchFn);

    await expect(client.updatePage('123', 'title', '<p></p>', 2)).rejects.toBeInstanceOf(ConfluenceApiError);
    await expect(client.updatePage('123', 'title', '<p></p>', 2)).rejects.toMatchObject({
      kind: 'rate_limited',
      status: 429,
    });
  });
});
