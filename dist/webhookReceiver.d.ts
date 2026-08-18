export declare function verifyWebhookSignature(payload: string, signatureHeader: string | undefined, secret: string): boolean;
export interface WebhookResult {
    accepted: boolean;
    reason?: string;
}
export declare class WebhookReceiver {
    private readonly secret;
    private readonly onTrigger;
    constructor(secret: string, onTrigger: () => void);
    handle(payload: string, signatureHeader: string | undefined): WebhookResult;
}
