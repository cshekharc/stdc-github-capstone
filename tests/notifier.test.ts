import { Notifier, ConsoleNotificationChannel, NotificationMessage } from '../src/notifier';

describe('Notifier', () => {
  it('forwards the notification message unchanged to the injected channel', async () => {
    const channel = { send: jest.fn().mockResolvedValue(undefined) };
    const notifier = new Notifier(channel);
    const message: NotificationMessage = {
      severity: 'error',
      kind: 'auth_error',
      reason: 'GH_TOKEN expired',
      runId: 'run-123',
    };

    await notifier.notify(message);

    expect(channel.send).toHaveBeenCalledWith(message);
  });

  it('supports all documented notification kinds', async () => {
    const channel = { send: jest.fn().mockResolvedValue(undefined) };
    const notifier = new Notifier(channel);

    const kinds: NotificationMessage['kind'][] = [
      'scan_failure',
      'auth_error',
      'rate_limit_exhausted',
      'integrity_check_failure',
    ];

    for (const kind of kinds) {
      await notifier.notify({ severity: 'error', kind, reason: 'test' });
    }

    expect(channel.send).toHaveBeenCalledTimes(4);
  });
});

describe('ConsoleNotificationChannel', () => {
  it('logs the notification via console.error', async () => {
    const spy = jest.spyOn(console, 'error').mockImplementation(() => undefined);
    const channel = new ConsoleNotificationChannel();

    await channel.send({ severity: 'warning', kind: 'scan_failure', reason: 'repo not found', runId: 'run-1' });

    expect(spy).toHaveBeenCalledWith(
      expect.stringContaining('scan_failure - repo not found (run run-1)'),
    );
    spy.mockRestore();
  });

  it('omits the run suffix when no runId is provided', async () => {
    const spy = jest.spyOn(console, 'error').mockImplementation(() => undefined);
    const channel = new ConsoleNotificationChannel();

    await channel.send({ severity: 'error', kind: 'integrity_check_failure', reason: 'marker missing' });

    expect(spy).toHaveBeenCalledWith(expect.not.stringContaining('(run'));
    spy.mockRestore();
  });
});
