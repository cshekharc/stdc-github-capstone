import { createHmac, timingSafeEqual } from 'crypto';

const SIGNATURE_PREFIX = 'sha256=';

export function verifyWebhookSignature(
  payload: string,
  signatureHeader: string | undefined,
  secret: string,
): boolean {
  if (!secret || !signatureHeader || !signatureHeader.startsWith(SIGNATURE_PREFIX)) {
    return false;
  }

  const expected = SIGNATURE_PREFIX + createHmac('sha256', secret).update(payload).digest('hex');
  const expectedBuf = Buffer.from(expected);
  const actualBuf = Buffer.from(signatureHeader);

  // Buffers must match length before timingSafeEqual, and mismatched length is itself invalid.
  return expectedBuf.length === actualBuf.length && timingSafeEqual(expectedBuf, actualBuf);
}

export interface WebhookResult {
  accepted: boolean;
  reason?: string;
}

// NOTE: webhook signing secret is not yet provisioned (impl-plan.md task 8);
// until it is, verification always fails closed rather than accepting unsigned events.
export class WebhookReceiver {
  constructor(
    private readonly secret: string,
    private readonly onTrigger: () => void,
  ) {}

  handle(payload: string, signatureHeader: string | undefined): WebhookResult {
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
