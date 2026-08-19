import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { RunStateStore } from '../src/runStateStore';

describe('RunStateStore', () => {
  let dbPath: string;
  let store: RunStateStore;

  beforeEach(() => {
    dbPath = path.join(os.tmpdir(), `run-state-${Date.now()}-${Math.random()}.sqlite`);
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

  it('creates and retrieves a run record', () => {
    const created = store.createRun('run-1', 'in_progress', { stage: 'ingestion' });

    expect(created.id).toBe('run-1');
    expect(created.status).toBe('in_progress');

    const fetched = store.getRun('run-1');
    expect(fetched).toEqual(created);
  });

  it('returns undefined for an unknown run id', () => {
    expect(store.getRun('missing')).toBeUndefined();
  });

  it('updates run status and data', () => {
    store.createRun('run-2', 'in_progress');

    const updated = store.updateRunStatus('run-2', 'pending_review', { draftId: 'draft-1' });

    expect(updated.status).toBe('pending_review');
    expect(updated.data).toEqual({ draftId: 'draft-1' });
    expect(store.getRun('run-2')).toEqual(updated);
  });

  it('throws when updating a run that does not exist', () => {
    expect(() => store.updateRunStatus('missing', 'failed')).toThrow('Cannot update unknown run');
  });

  it('lists runs filtered by status', () => {
    store.createRun('run-a', 'pending_review');
    store.createRun('run-b', 'in_progress');
    store.createRun('run-c', 'pending_review');

    const pending = store.listRunsByStatus('pending_review');

    expect(pending.map((r) => r.id).sort()).toEqual(['run-a', 'run-c']);
  });

  it('getLastCompletedRun returns undefined when no completed runs exist', () => {
    store.createRun('run-a', 'in_progress');
    expect(store.getLastCompletedRun()).toBeUndefined();
  });

  it('getLastCompletedRun returns the most recently updated completed run', () => {
    store.createRun('run-old', 'in_progress');
    store.updateRunStatus('run-old', 'completed', { templateSectionIds: ['overview'] });
    store.createRun('run-new', 'in_progress');
    store.updateRunStatus('run-new', 'completed', { templateSectionIds: ['overview', 'deps'] });

    const last = store.getLastCompletedRun();
    expect(last?.id).toBe('run-new');
    expect(last?.data.templateSectionIds).toEqual(['overview', 'deps']);
  });

  it('persists data durably across store instances (same file)', () => {
    store.createRun('run-durable', 'pending_review', { note: 'survive restart' });
    store.close();

    const reopened = new RunStateStore(dbPath);
    expect(reopened.getRun('run-durable')?.data).toEqual({ note: 'survive restart' });
    reopened.close();

    // reassign so afterEach's close() call doesn't double-close
    store = new RunStateStore(dbPath);
  });
});
