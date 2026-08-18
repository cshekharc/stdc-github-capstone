type ScheduleFn = (expression: string, task: () => void) => {
    stop: () => void;
};
export declare class SchedulerTrigger {
    private readonly cronExpression;
    private readonly onTrigger;
    private readonly scheduleFn;
    private task?;
    constructor(cronExpression: string, onTrigger: () => void, scheduleFn?: ScheduleFn);
    start(): void;
    stop(): void;
}
export {};
