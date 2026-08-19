export interface ConfluencePage {
  id: string;
  title: string;
  version: number;
  storageValue: string;
}

export type ConfluenceErrorKind = 'auth_error' | 'rate_limited' | 'other';

export class ConfluenceApiError extends Error {
  constructor(message: string, public readonly status: number, public readonly kind: ConfluenceErrorKind) {
    super(message);
    this.name = 'ConfluenceApiError';
  }
}

// NOTE: requires CONFLUENCE_TOKEN to be provisioned (impl-plan.md task 12);
// constructor fails fast rather than silently operating unauthenticated.
export class ConfluenceClient {
  constructor(
    private readonly baseUrl: string,
    private readonly token: string,
    private readonly fetchFn: typeof fetch = fetch,
    // Atlassian Cloud personal API tokens require Basic auth (email:token).
    // Data Center/Server PATs use Bearer. Supply email for Cloud deployments.
    private readonly email?: string,
  ) {
    if (!token) {
      throw new Error('Confluence API token is required to construct ConfluenceClient');
    }
  }

  async getPage(pageId: string): Promise<ConfluencePage> {
    const response = await this.fetchFn(
      `${this.baseUrl}/rest/api/content/${pageId}?expand=body.storage,version`,
      { headers: this.authHeaders() },
    );
    if (!response.ok) {
      throw toConfluenceApiError(response, `Failed to fetch Confluence page ${pageId}`);
    }

    const data = (await response.json()) as {
      id: string;
      title: string;
      version: { number: number };
      body: { storage: { value: string } };
    };

    return {
      id: data.id,
      title: data.title,
      version: data.version.number,
      storageValue: data.body.storage.value,
    };
  }

  async updatePage(pageId: string, title: string, storageValue: string, newVersion: number): Promise<void> {
    const response = await this.fetchFn(`${this.baseUrl}/rest/api/content/${pageId}`, {
      method: 'PUT',
      headers: { ...this.authHeaders(), 'Content-Type': 'application/json' },
      body: JSON.stringify({
        id: pageId,
        type: 'page',
        title,
        version: { number: newVersion },
        body: { storage: { value: storageValue, representation: 'storage' } },
      }),
    });
    if (!response.ok) {
      throw toConfluenceApiError(response, `Failed to update Confluence page ${pageId}`);
    }
  }

  private authHeaders(): Record<string, string> {
    if (this.email) {
      const encoded = Buffer.from(`${this.email}:${this.token}`).toString('base64');
      return { Authorization: `Basic ${encoded}` };
    }
    return { Authorization: `Bearer ${this.token}` };
  }
}

function toConfluenceApiError(response: Response, message: string): ConfluenceApiError {
  const kind: ConfluenceErrorKind =
    response.status === 401 || response.status === 403
      ? 'auth_error'
      : response.status === 429
        ? 'rate_limited'
        : 'other';
  return new ConfluenceApiError(`${message} (status ${response.status})`, response.status, kind);
}
