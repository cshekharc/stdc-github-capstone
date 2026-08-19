import { Database } from 'node-sqlite3-wasm';

// Opens a WAL-mode SQLite database and applies the given schema; shared by
// RunStateStore and FactHistoryStore to avoid duplicating this bootstrap.
export function openWalDatabase(filePath: string, schemaSql: string): Database {
  const db = new Database(filePath);
  db.exec('PRAGMA journal_mode = WAL;');
  db.exec(schemaSql);
  return db;
}
