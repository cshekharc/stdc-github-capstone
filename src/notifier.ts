export type NotificationKind =
  | 'scan_failure'
  | 'auth_error'
  | 'rate_limit_exhausted'
  | 'integrity_check_failure';

export interface NotificationMessage {
  severity: 'error' | 'warning';
  kind: NotificationKind;
  reason: string;
  runId?: string;
}

export interface NotificationChannel {
  send(message: NotificationMessage): Promise<void>;
}

// NOTE: delivery channel (email/Slack/PagerDuty) is undecided (architecture.md
// Open Items); defaults to logging until that decision is made.
export class ConsoleNotificationChannel implements NotificationChannel {
  async send(message: NotificationMessage): Promise<void> {
    const runSuffix = message.runId ? ` (run ${message.runId})` : '';
    console.error(`[Notifier:${message.severity}] ${message.kind} - ${message.reason}${runSuffix}`);
  }
}

// Alerts on failures that occur during an unattended scheduled/webhook run.
export class Notifier {
  constructor(private readonly channel: NotificationChannel = new ConsoleNotificationChannel()) {}

  async notify(message: NotificationMessage): Promise<void> {
    await this.channel.send(message);
  }
}
