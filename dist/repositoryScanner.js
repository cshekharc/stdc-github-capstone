"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.RepositoryScanner = exports.RepositoryScanError = void 0;
const retry_1 = require("./retry");
class RepositoryScanError extends Error {
    kind;
    constructor(message, kind) {
        super(message);
        this.kind = kind;
        this.name = 'RepositoryScanError';
    }
}
exports.RepositoryScanError = RepositoryScanError;
// Fetches full repo contents for a branch (main by default) via GitHubClient.
// Transient errors (5xx/429) are retried with backoff; permanent errors
// (401/404) fail fast as a distinct, non-retried RepositoryScanError.
class RepositoryScanner {
    client;
    retry;
    constructor(client, retryOptions = {}) {
        this.client = client;
        this.retry = (0, retry_1.resolveRetryOptions)(retryOptions);
    }
    async scanRepository(owner, repo, ref = 'main') {
        return this.scanPath(owner, repo, '', ref);
    }
    async scanPath(owner, repo, path, ref) {
        const entries = await this.getContentWithRetry(owner, repo, path, ref);
        const entryList = toArray(entries);
        const files = [];
        for (const entry of entryList) {
            if (entry.type === 'dir') {
                files.push(...(await this.scanPath(owner, repo, entry.path, ref)));
            }
            else if (entry.type === 'file') {
                files.push(await this.fetchFile(owner, repo, entry.path, ref));
            }
        }
        return files;
    }
    async fetchFile(owner, repo, path, ref) {
        const entry = toArray(await this.getContentWithRetry(owner, repo, path, ref))[0];
        return {
            path: entry.path,
            content: entry.content ? Buffer.from(entry.content, 'base64').toString('utf-8') : '',
        };
    }
    async getContentWithRetry(owner, repo, path, ref) {
        return (0, retry_1.withRetry)(() => this.client.getRepositoryContents(owner, repo, path, ref), this.retry, (error, attempt, maxAttempts) => {
            const status = getStatus(error);
            if (status === 401) {
                return {
                    action: 'throw',
                    error: new RepositoryScanError(`Authentication failed while scanning "${path || '/'}"`, 'auth_error'),
                };
            }
            if (status === 404) {
                return {
                    action: 'throw',
                    error: new RepositoryScanError(`Repository or path not found: "${path || '/'}"`, 'not_found'),
                };
            }
            if (isTransient(status)) {
                if (attempt < maxAttempts) {
                    return { action: 'retry' };
                }
                return {
                    action: 'throw',
                    error: new RepositoryScanError(`Transient error persisted after ${attempt} attempts scanning "${path || '/'}"`, 'transient_exhausted'),
                };
            }
            return { action: 'rethrow' };
        });
    }
}
exports.RepositoryScanner = RepositoryScanner;
function getStatus(error) {
    if (typeof error === 'object' && error !== null && 'status' in error) {
        return error.status;
    }
    return undefined;
}
function isTransient(status) {
    return status !== undefined && (status >= 500 || status === 429);
}
function toArray(entries) {
    return Array.isArray(entries) ? entries : [entries];
}
//# sourceMappingURL=repositoryScanner.js.map