"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.Notifier = exports.ConsoleNotificationChannel = void 0;
// NOTE: delivery channel (email/Slack/PagerDuty) is undecided (architecture.md
// Open Items); defaults to logging until that decision is made.
class ConsoleNotificationChannel {
    async send(message) {
        const runSuffix = message.runId ? ` (run ${message.runId})` : '';
        console.error(`[Notifier:${message.severity}] ${message.kind} - ${message.reason}${runSuffix}`);
    }
}
exports.ConsoleNotificationChannel = ConsoleNotificationChannel;
// Alerts on failures that occur during an unattended scheduled/webhook run.
class Notifier {
    channel;
    constructor(channel = new ConsoleNotificationChannel()) {
        this.channel = channel;
    }
    async notify(message) {
        await this.channel.send(message);
    }
}
exports.Notifier = Notifier;
//# sourceMappingURL=notifier.js.map