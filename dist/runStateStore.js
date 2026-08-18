"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.RunStateStore = void 0;
const node_sqlite3_wasm_1 = require("node-sqlite3-wasm");
// Durable, file-backed run state (WAL journal mode) per architecture.md.
class RunStateStore {
    db;
    constructor(filePath) {
        this.db = new node_sqlite3_wasm_1.Database(filePath);
        this.db.exec('PRAGMA journal_mode = WAL;');
        this.db.exec(`
      CREATE TABLE IF NOT EXISTS runs (
        id TEXT PRIMARY KEY,
        status TEXT NOT NULL,
        data TEXT NOT NULL,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );
    `);
    }
    createRun(id, status, data = {}) {
        const now = new Date().toISOString();
        this.db.run('INSERT INTO runs (id, status, data, created_at, updated_at) VALUES (?, ?, ?, ?, ?)', [id, status, JSON.stringify(data), now, now]);
        return { id, status, data, createdAt: now, updatedAt: now };
    }
    getRun(id) {
        const row = this.db.get('SELECT * FROM runs WHERE id = ?', [id]);
        return row ? rowToRunRecord(row) : undefined;
    }
    updateRunStatus(id, status, data) {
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
    listRunsByStatus(status) {
        const rows = this.db.all('SELECT * FROM runs WHERE status = ? ORDER BY created_at', [status]);
        return rows.map(rowToRunRecord);
    }
    close() {
        this.db.close();
    }
}
exports.RunStateStore = RunStateStore;
function rowToRunRecord(row) {
    return {
        id: row.id,
        status: row.status,
        data: JSON.parse(row.data),
        createdAt: row.created_at,
        updatedAt: row.updated_at,
    };
}
//# sourceMappingURL=runStateStore.js.map