import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { FactHistoryStore } from '../src/factHistoryStore';

describe('FactHistoryStore', () => {
  let dbPath: string;
  let store: FactHistoryStore;

  beforeEach(() => {
    dbPath = path.join(os.tmpdir(), `fact-history-${Date.now()}-${Math.random()}.sqlite`);
    store = new FactHistoryStore(dbPath);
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

  it('records and retrieves published facts for a section', () => {
    const recorded = store.recordPublishedFacts('deps', { lodash: '4.17.21' });

    expect(recorded.sectionId).toBe('deps');
    expect(store.getLastPublishedFacts('deps')?.facts).toEqual({ lodash: '4.17.21' });
  });

  it('returns undefined for a section with no history', () => {
    expect(store.getLastPublishedFacts('unknown-section')).toBeUndefined();
  });

  it('overwrites the previous fact set for the same section (upsert)', () => {
    store.recordPublishedFacts('deps', { lodash: '4.17.20' });
    store.recordPublishedFacts('deps', { lodash: '4.17.21' });

    const history = store.getAllSections();
    expect(history).toHaveLength(1);
    expect(history[0].facts).toEqual({ lodash: '4.17.21' });
  });

  it('tracks history independently per section', () => {
    store.recordPublishedFacts('deps', { lodash: '4.17.21' });
    store.recordPublishedFacts('endpoints', { count: 3 });

    expect(store.getAllSections().map((r) => r.sectionId).sort()).toEqual(['deps', 'endpoints']);
  });

  it('persists across store instances (simulated restart)', () => {
    store.recordPublishedFacts('deps', { lodash: '4.17.21' });
    store.close();

    const reopened = new FactHistoryStore(dbPath);
    expect(reopened.getLastPublishedFacts('deps')?.facts).toEqual({ lodash: '4.17.21' });
    reopened.close();

    // reassign so afterEach's close() call doesn't double-close
    store = new FactHistoryStore(dbPath);
  });
});
