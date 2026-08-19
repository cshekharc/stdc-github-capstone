"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.ConfluenceClient = exports.ConfluenceApiError = void 0;
class ConfluenceApiError extends Error {
    status;
    kind;
    constructor(message, status, kind) {
        super(message);
        this.status = status;
        this.kind = kind;
        this.name = 'ConfluenceApiError';
    }
}
exports.ConfluenceApiError = ConfluenceApiError;
// NOTE: requires CONFLUENCE_TOKEN to be provisioned (impl-plan.md task 12);
// constructor fails fast rather than silently operating unauthenticated.
class ConfluenceClient {
    baseUrl;
    token;
    fetchFn;
    email;
    constructor(baseUrl, token, fetchFn = fetch, 
    // Atlassian Cloud personal API tokens require Basic auth (email:token).
    // Data Center/Server PATs use Bearer. Supply email for Cloud deployments.
    email) {
        this.baseUrl = baseUrl;
        this.token = token;
        this.fetchFn = fetchFn;
        this.email = email;
        if (!token) {
            throw new Error('Confluence API token is required to construct ConfluenceClient');
        }
    }
    async getPage(pageId) {
        const response = await this.fetchFn(`${this.baseUrl}/rest/api/content/${pageId}?expand=body.storage,version`, { headers: this.authHeaders() });
        if (!response.ok) {
            throw toConfluenceApiError(response, `Failed to fetch Confluence page ${pageId}`);
        }
        const data = (await response.json());
        return {
            id: data.id,
            title: data.title,
            version: data.version.number,
            storageValue: data.body.storage.value,
        };
    }
    async updatePage(pageId, title, storageValue, newVersion) {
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
    authHeaders() {
        if (this.email) {
            const encoded = Buffer.from(`${this.email}:${this.token}`).toString('base64');
            return { Authorization: `Basic ${encoded}` };
        }
        return { Authorization: `Bearer ${this.token}` };
    }
}
exports.ConfluenceClient = ConfluenceClient;
function toConfluenceApiError(response, message) {
    const kind = response.status === 401 || response.status === 403
        ? 'auth_error'
        : response.status === 429
            ? 'rate_limited'
            : 'other';
    return new ConfluenceApiError(`${message} (status ${response.status})`, response.status, kind);
}
//# sourceMappingURL=confluenceClient.js.map