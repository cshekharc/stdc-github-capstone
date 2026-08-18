export type NotificationKind = 'scan_failure' | 'auth_error' | 'rate_limit_exhausted' | 'integrity_check_failure';
export interface NotificationMessage {
    severity: 'error' | 'warning';
    kind: NotificationKind;
    reason: string;
    runId?: string;
}
export interface NotificationChannel {
    send(message: NotificationMessage): Promise<void>;
}
export declare class ConsoleNotificationChannel implements NotificationChannel {
    send(message: NotificationMessage): Promise<void>;
}
export declare class Notifier {
    private readonly channel;
    constructor(channel?: NotificationChannel);
    notify(message: NotificationMessage): Promise<void>;
}
