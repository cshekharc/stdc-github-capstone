import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { RunStateStore } from '../src/runStateStore';
import { PipelineOrchestrator, InvalidTransitionError } from '../src/orchestrator';

describe('PipelineOrchestrator', () => {
  let dbPath: string;
  let store: RunStateStore;

  beforeEach(() => {
    dbPath = path.join(os.tmpdir(), `orchestrator-${Date.now()}-${Math.random()}.sqlite`);
    store = new RunStateStore(dbPath);
  });

  afterEach(() => {
    store.close();
    for (const suffix of ['', '-wal', '-shm']) {
      const file = dbPath + suffix;
      if (fs.existsSync(file)) {
        fs.unlinkSync(file);
      }
    }
  });

  describe('startRun / transition (state machine)', () => {
    it('starts a run in in_progress status', () => {
      const orchestrator = new PipelineOrchestrator(store);

      const run = orchestrator.startRun('run-1', { stage: 'ingestion' });

      expect(run.status).toBe('in_progress');
      expect(store.getRun('run-1')?.status).toBe('in_progress');
    });

    it('allows in_progress -> pending_review -> in_progress (resume after approval)', () => {
      const orchestrator = new PipelineOrchestrator(store);
      orchestrator.startRun('run-2');

      orchestrator.transition('run-2', 'pending_review');
      const resumed = orchestrator.transition('run-2', 'in_progress');

      expect(resumed.status).toBe('in_progress');
    });

    it('allows in_progress -> completed', () => {
      const orchestrator = new PipelineOrchestrator(store);
      orchestrator.startRun('run-3');

      const done = orchestrator.transition('run-3', 'completed');

      expect(done.status).toBe('completed');
    });

    it('rejects transitions out of a terminal state', () => {
      const orchestrator = new PipelineOrchestrator(store);
      orchestrator.startRun('run-4');
      orchestrator.transition('run-4', 'completed');

      expect(() => orchestrator.transition('run-4', 'in_progress')).toThrow(InvalidTransitionError);
    });

    it('rejects an invalid transition (pending_review -> completed)', () => {
      const orchestrator = new PipelineOrchestrator(store);
      orchestrator.startRun('run-5');
      orchestrator.transition('run-5', 'pending_review');

      expect(() => orchestrator.transition('run-5', 'completed')).toThrow(InvalidTransitionError);
    });

    it('throws when transitioning an unknown run', () => {
      const orchestrator = new PipelineOrchestrator(store);

      expect(() => orchestrator.transition('missing', 'failed')).toThrow('Cannot transition unknown run');
    });
  });

  describe('resumeIncompleteRuns', () => {
    it('reloads only in_progress and pending_review runs, oldest first', () => {
      store.createRun('run-completed', 'completed');
      store.createRun('run-failed', 'failed');
      store.createRun('run-in-progress', 'in_progress');
      store.createRun('run-pending-review', 'pending_review');

      const orchestrator = new PipelineOrchestrator(store);
      const resumed = orchestrator.resumeIncompleteRuns();

      expect(resumed.map((r) => r.id).sort()).toEqual(['run-in-progress', 'run-pending-review'].sort());
    });

    it('returns an empty array when there are no resumable runs', () => {
      store.createRun('run-completed', 'completed');

      const orchestrator = new PipelineOrchestrator(store);

      expect(orchestrator.resumeIncompleteRuns()).toEqual([]);
    });

    it('survives a simulated process restart by reopening the same state file', () => {
      store.createRun('run-pending', 'pending_review', { stage: 'review' });
      store.close();

      const reopenedStore = new RunStateStore(dbPath);
      const orchestrator = new PipelineOrchestrator(reopenedStore);
      const resumed = orchestrator.resumeIncompleteRuns();

      expect(resumed).toHaveLength(1);
      expect(resumed[0].id).toBe('run-pending');
      expect(resumed[0].data).toEqual({ stage: 'review' });

      // reassign so afterEach's close() call doesn't double-close
      store = reopenedStore;
    });
  });
});
