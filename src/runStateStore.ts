import { Database } from 'node-sqlite3-wasm';
import { openWalDatabase } from './sqliteStore';

export type RunStatus =
  | 'in_progress'
  | 'pending_review'
  | 'completed'
  | 'failed';

export interface RunRecord {
  id: string;
  status: RunStatus;
  data: Record<string, unknown>;
  createdAt: string;
  updatedAt: string;
}

// Durable, file-backed run state (WAL journal mode) per architecture.md.
export class RunStateStore {
  private readonly db: Database;

  constructor(filePath: string) {
    this.db = openWalDatabase(
      filePath,
      `CREATE TABLE IF NOT EXISTS runs (
        id TEXT PRIMARY KEY,
        status TEXT NOT NULL,
        data TEXT NOT NULL,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );`,
    );
  }

  createRun(id: string, status: RunStatus, data: Record<string, unknown> = {}): RunRecord {
    const now = new Date().toISOString();
    this.db.run(
      'INSERT INTO runs (id, status, data, created_at, updated_at) VALUES (?, ?, ?, ?, ?)',
      [id, status, JSON.stringify(data), now, now],
    );
    return { id, status, data, createdAt: now, updatedAt: now };
  }

  getRun(id: string): RunRecord | undefined {
    const row = this.db.get('SELECT * FROM runs WHERE id = ?', [id]);
    return row ? rowToRunRecord(row) : undefined;
  }

  updateRunStatus(id: string, status: RunStatus, data?: Record<string, unknown>): RunRecord {
    const existing = this.getRun(id);
    if (!existing) {
      throw new Error(`Cannot update unknown run: ${id}`);
    }

    const now = new Date().toISOString();
    const nextData = data ?? existing.data;
    this.db.run('UPDATE runs SET status = ?, data = ?, updated_at = ? WHERE id = ?', [
      status,
      JSON.stringify(nextData),
      now,
      id,
    ]);
    return { ...existing, status, data: nextData, updatedAt: now };
  }

  listRunsByStatus(status: RunStatus): RunRecord[] {
    const rows = this.db.all('SELECT * FROM runs WHERE status = ? ORDER BY created_at', [status]);
    return rows.map(rowToRunRecord);
  }

  getLastCompletedRun(): RunRecord | undefined {
    const row = this.db.get(
      'SELECT * FROM runs WHERE status = ? ORDER BY updated_at DESC LIMIT 1',
      ['completed'],
    );
    return row ? rowToRunRecord(row) : undefined;
  }

  close(): void {
    this.db.close();
  }
}

function rowToRunRecord(row: Record<string, unknown>): RunRecord {
  return {
    id: row.id as string,
    status: row.status as RunStatus,
    data: JSON.parse(row.data as string),
    createdAt: row.created_at as string,
    updatedAt: row.updated_at as string,
  };
}
