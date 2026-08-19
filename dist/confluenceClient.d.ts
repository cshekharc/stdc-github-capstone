export interface ConfluencePage {
    id: string;
    title: string;
    version: number;
    storageValue: string;
}
export type ConfluenceErrorKind = 'auth_error' | 'rate_limited' | 'other';
export declare class ConfluenceApiError extends Error {
    readonly status: number;
    readonly kind: ConfluenceErrorKind;
    constructor(message: string, status: number, kind: ConfluenceErrorKind);
}
export declare class ConfluenceClient {
    private readonly baseUrl;
    private readonly token;
    private readonly fetchFn;
    private readonly email?;
    constructor(baseUrl: string, token: string, fetchFn?: typeof fetch, email?: string | undefined);
    getPage(pageId: string): Promise<ConfluencePage>;
    updatePage(pageId: string, title: string, storageValue: string, newVersion: number): Promise<void>;
    private authHeaders;
}
