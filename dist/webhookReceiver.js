"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.WebhookReceiver = void 0;
exports.verifyWebhookSignature = verifyWebhookSignature;
const crypto_1 = require("crypto");
const SIGNATURE_PREFIX = 'sha256=';
function verifyWebhookSignature(payload, signatureHeader, secret) {
    if (!secret || !signatureHeader || !signatureHeader.startsWith(SIGNATURE_PREFIX)) {
        return false;
    }
    const expected = SIGNATURE_PREFIX + (0, crypto_1.createHmac)('sha256', secret).update(payload).digest('hex');
    const expectedBuf = Buffer.from(expected);
    const actualBuf = Buffer.from(signatureHeader);
    // Buffers must match length before timingSafeEqual, and mismatched length is itself invalid.
    return expectedBuf.length === actualBuf.length && (0, crypto_1.timingSafeEqual)(expectedBuf, actualBuf);
}
// NOTE: webhook signing secret is not yet provisioned (impl-plan.md task 8);
// until it is, verification always fails closed rather than accepting unsigned events.
class WebhookReceiver {
    secret;
    onTrigger;
    constructor(secret, onTrigger) {
        this.secret = secret;
        this.onTrigger = onTrigger;
    }
    handle(payload, signatureHeader) {
        if (!this.secret) {
            return { accepted: false, reason: 'Webhook secret not configured' };
        }
        if (!verifyWebhookSignature(payload, signatureHeader, this.secret)) {
            return { accepted: false, reason: 'Invalid signature' };
        }
        this.onTrigger();
        return { accepted: true };
    }
}
exports.WebhookReceiver = WebhookReceiver;
//# sourceMappingURL=webhookReceiver.js.map