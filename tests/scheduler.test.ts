import { SchedulerTrigger } from '../src/scheduler';

describe('SchedulerTrigger', () => {
  it('throws on construction for an invalid cron expression', () => {
    expect(() => new SchedulerTrigger('not-a-cron-expression', jest.fn())).toThrow(
      'Invalid cron expression',
    );
  });

  it('does not throw for a valid cron expression', () => {
    expect(() => new SchedulerTrigger('0 * * * *', jest.fn())).not.toThrow();
  });

  it('invokes onTrigger each time the scheduled task fires', () => {
    let capturedCallback: (() => void) | undefined;
    const fakeScheduleFn = jest.fn((_expression: string, task: () => void) => {
      capturedCallback = task;
      return { stop: jest.fn() };
    });
    const onTrigger = jest.fn();

    const scheduler = new SchedulerTrigger('0 * * * *', onTrigger, fakeScheduleFn);
    scheduler.start();
    capturedCallback?.();
    capturedCallback?.();

    expect(fakeScheduleFn).toHaveBeenCalledWith('0 * * * *', expect.any(Function));
    expect(onTrigger).toHaveBeenCalledTimes(2);
  });

  it('stops the underlying scheduled task', () => {
    const stopMock = jest.fn();
    const fakeScheduleFn = jest.fn(() => ({ stop: stopMock }));

    const scheduler = new SchedulerTrigger('0 * * * *', jest.fn(), fakeScheduleFn);
    scheduler.start();
    scheduler.stop();

    expect(stopMock).toHaveBeenCalledTimes(1);
  });

  it('does not throw when stop() is called before start()', () => {
    const scheduler = new SchedulerTrigger('0 * * * *', jest.fn());
    expect(() => scheduler.stop()).not.toThrow();
  });
});
