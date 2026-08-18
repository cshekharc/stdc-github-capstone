"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.FactHistoryStore = void 0;
const node_sqlite3_wasm_1 = require("node-sqlite3-wasm");
// Persists the last successfully published facts per section, enabling
// regression detection (a previously-verified fact becoming unverifiable).
class FactHistoryStore {
    db;
    constructor(filePath) {
        this.db = new node_sqlite3_wasm_1.Database(filePath);
        this.db.exec('PRAGMA journal_mode = WAL;');
        this.db.exec(`
      CREATE TABLE IF NOT EXISTS fact_history (
        section_id TEXT PRIMARY KEY,
        facts TEXT NOT NULL,
        published_at TEXT NOT NULL
      );
    `);
    }
    recordPublishedFacts(sectionId, facts) {
        const publishedAt = new Date().toISOString();
        this.db.run(`INSERT INTO fact_history (section_id, facts, published_at) VALUES (?, ?, ?)
       ON CONFLICT(section_id) DO UPDATE SET facts = excluded.facts, published_at = excluded.published_at`, [sectionId, JSON.stringify(facts), publishedAt]);
        return { sectionId, facts, publishedAt };
    }
    getLastPublishedFacts(sectionId) {
        const row = this.db.get('SELECT * FROM fact_history WHERE section_id = ?', [sectionId]);
        return row ? rowToFactRecord(row) : undefined;
    }
    getAllSections() {
        const rows = this.db.all('SELECT * FROM fact_history ORDER BY section_id');
        return rows.map(rowToFactRecord);
    }
    close() {
        this.db.close();
    }
}
exports.FactHistoryStore = FactHistoryStore;
function rowToFactRecord(row) {
    return {
        sectionId: row.section_id,
        facts: JSON.parse(row.facts),
        publishedAt: row.published_at,
    };
}
//# sourceMappingURL=factHistoryStore.js.map