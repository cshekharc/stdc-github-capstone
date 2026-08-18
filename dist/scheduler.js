"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.SchedulerTrigger = void 0;
const node_cron_1 = __importDefault(require("node-cron"));
// Wraps node-cron; invokes onTrigger on each scheduled tick to start a pipeline run.
class SchedulerTrigger {
    cronExpression;
    onTrigger;
    scheduleFn;
    task;
    constructor(cronExpression, onTrigger, scheduleFn = node_cron_1.default.schedule) {
        this.cronExpression = cronExpression;
        this.onTrigger = onTrigger;
        this.scheduleFn = scheduleFn;
        if (!node_cron_1.default.validate(cronExpression)) {
            throw new Error(`Invalid cron expression: ${cronExpression}`);
        }
    }
    start() {
        this.task = this.scheduleFn(this.cronExpression, () => this.onTrigger());
    }
    stop() {
        this.task?.stop();
    }
}
exports.SchedulerTrigger = SchedulerTrigger;
//# sourceMappingURL=scheduler.js.map