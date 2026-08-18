import { createHmac } from 'crypto';
import { WebhookReceiver, verifyWebhookSignature } from '../src/webhookReceiver';

function sign(payload: string, secret: string): string {
  return 'sha256=' + createHmac('sha256', secret).update(payload).digest('hex');
}

describe('verifyWebhookSignature', () => {
  it('accepts a correctly signed payload', () => {
    const payload = '{"event":"push"}';
    const secret = 'test-secret';

    expect(verifyWebhookSignature(payload, sign(payload, secret), secret)).toBe(true);
  });

  it('rejects a payload signed with the wrong secret', () => {
    const payload = '{"event":"push"}';

    expect(verifyWebhookSignature(payload, sign(payload, 'wrong-secret'), 'test-secret')).toBe(false);
  });

  it('rejects a tampered payload', () => {
    const secret = 'test-secret';
    const signature = sign('{"event":"push"}', secret);

    expect(verifyWebhookSignature('{"event":"push","extra":true}', signature, secret)).toBe(false);
  });

  it('rejects a missing signature header', () => {
    expect(verifyWebhookSignature('{}', undefined, 'test-secret')).toBe(false);
  });

  it('rejects when the secret is empty (not yet provisioned)', () => {
    const payload = '{}';
    expect(verifyWebhookSignature(payload, sign(payload, ''), '')).toBe(false);
  });
});

describe('WebhookReceiver', () => {
  it('invokes onTrigger and accepts a validly signed request', () => {
    const secret = 'test-secret';
    const onTrigger = jest.fn();
    const receiver = new WebhookReceiver(secret, onTrigger);
    const payload = '{"event":"push"}';

    const result = receiver.handle(payload, sign(payload, secret));

    expect(result).toEqual({ accepted: true });
    expect(onTrigger).toHaveBeenCalledTimes(1);
  });

  it('rejects and does not trigger on an invalid signature', () => {
    const onTrigger = jest.fn();
    const receiver = new WebhookReceiver('test-secret', onTrigger);

    const result = receiver.handle('{"event":"push"}', 'sha256=deadbeef');

    expect(result.accepted).toBe(false);
    expect(result.reason).toBe('Invalid signature');
    expect(onTrigger).not.toHaveBeenCalled();
  });

  it('rejects and does not trigger when secret is not configured', () => {
    const onTrigger = jest.fn();
    const receiver = new WebhookReceiver('', onTrigger);

    const result = receiver.handle('{"event":"push"}', 'sha256=anything');

    expect(result).toEqual({ accepted: false, reason: 'Webhook secret not configured' });
    expect(onTrigger).not.toHaveBeenCalled();
  });
});
