import cron from 'node-cron';

type ScheduleFn = (expression: string, task: () => void) => { stop: () => void };

// Wraps node-cron; invokes onTrigger on each scheduled tick to start a pipeline run.
export class SchedulerTrigger {
  private task?: { stop: () => void };

  constructor(
    private readonly cronExpression: string,
    private readonly onTrigger: () => void,
    private readonly scheduleFn: ScheduleFn = cron.schedule,
  ) {
    if (!cron.validate(cronExpression)) {
      throw new Error(`Invalid cron expression: ${cronExpression}`);
    }
  }

  start(): void {
    this.task = this.scheduleFn(this.cronExpression, () => this.onTrigger());
  }

  stop(): void {
    this.task?.stop();
  }
}
