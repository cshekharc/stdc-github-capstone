"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.ConfluencePublisher = exports.ConfluencePublishError = void 0;
const retry_1 = require("./retry");
class ConfluencePublishError extends Error {
    kind;
    constructor(message, kind) {
        super(message);
        this.kind = kind;
        this.name = 'ConfluencePublishError';
    }
}
exports.ConfluencePublishError = ConfluencePublishError;
// Writes the assembled page in a single request (atomic: no partial-section
// writes survive an exhausted retry); retries on rate limiting, fails fast on
// auth errors, and records newly published facts to Fact History Store.
class ConfluencePublisher {
    client;
    historyStore;
    retry;
    constructor(client, historyStore, retryOptions = {}) {
        this.client = client;
        this.historyStore = historyStore;
        this.retry = (0, retry_1.resolveRetryOptions)(retryOptions);
    }
    async publish(pageId, sections, factsBySection = {}) {
        if (!sections.some((s) => s.changed)) {
            return { published: false };
        }
        const page = await this.client.getPage(pageId);
        const newBody = assembleBody(sections);
        await this.updateWithRetry(pageId, page.title, newBody, page.version + 1);
        this.recordPublishedFacts(sections, factsBySection);
        return { published: true };
    }
    async updateWithRetry(pageId, title, body, version) {
        await (0, retry_1.withRetry)(() => this.client.updatePage(pageId, title, body, version), this.retry, (error, attempt, maxAttempts) => {
            const kind = classifyPublishError(error);
            if (kind === 'auth_error') {
                return {
                    action: 'throw',
                    error: new ConfluencePublishError('Confluence authentication failed during publish', 'auth_error'),
                };
            }
            if (kind === 'rate_limited') {
                if (attempt < maxAttempts) {
                    return { action: 'retry' };
                }
                return {
                    action: 'throw',
                    error: new ConfluencePublishError(`Publish failed after ${attempt} attempts due to persistent rate limiting`, 'exhausted_retries'),
                };
            }
            return { action: 'rethrow' };
        });
    }
    recordPublishedFacts(sections, factsBySection) {
        if (!this.historyStore) {
            return;
        }
        for (const section of sections) {
            if (!section.changed) {
                continue;
            }
            const verifiedFacts = (factsBySection[section.id] ?? []).filter((f) => f.status === 'verified');
            if (verifiedFacts.length === 0) {
                continue;
            }
            const record = Object.fromEntries(verifiedFacts.map((f) => [f.name, f.version]));
            this.historyStore.recordPublishedFacts(section.id, record);
        }
    }
}
exports.ConfluencePublisher = ConfluencePublisher;
function assembleBody(sections) {
    return sections.map((s) => `<h2>${s.heading}</h2>${s.contentXhtml}`).join('\n');
}
function classifyPublishError(error) {
    if (error && typeof error === 'object' && 'kind' in error) {
        const kind = error.kind;
        if (kind === 'auth_error')
            return 'auth_error';
        if (kind === 'rate_limited')
            return 'rate_limited';
    }
    return 'other';
}
//# sourceMappingURL=confluencePublisher.js.map