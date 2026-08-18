"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.openWalDatabase = openWalDatabase;
const node_sqlite3_wasm_1 = require("node-sqlite3-wasm");
// Opens a WAL-mode SQLite database and applies the given schema; shared by
// RunStateStore and FactHistoryStore to avoid duplicating this bootstrap.
function openWalDatabase(filePath, schemaSql) {
    const db = new node_sqlite3_wasm_1.Database(filePath);
    db.exec('PRAGMA journal_mode = WAL;');
    db.exec(schemaSql);
    return db;
}
//# sourceMappingURL=sqliteStore.js.map