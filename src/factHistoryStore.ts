import { Database } from 'node-sqlite3-wasm';

export interface FactRecord {
  sectionId: string;
  facts: Record<string, unknown>;
  publishedAt: string;
}

// Persists the last successfully published facts per section, enabling
// regression detection (a previously-verified fact becoming unverifiable).
export class FactHistoryStore {
  private readonly db: Database;

  constructor(filePath: string) {
    this.db = new Database(filePath);
    this.db.exec('PRAGMA journal_mode = WAL;');
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS fact_history (
        section_id TEXT PRIMARY KEY,
        facts TEXT NOT NULL,
        published_at TEXT NOT NULL
      );
    `);
  }

  recordPublishedFacts(sectionId: string, facts: Record<string, unknown>): FactRecord {
    const publishedAt = new Date().toISOString();
    this.db.run(
      `INSERT INTO fact_history (section_id, facts, published_at) VALUES (?, ?, ?)
       ON CONFLICT(section_id) DO UPDATE SET facts = excluded.facts, published_at = excluded.published_at`,
      [sectionId, JSON.stringify(facts), publishedAt],
    );
    return { sectionId, facts, publishedAt };
  }

  getLastPublishedFacts(sectionId: string): FactRecord | undefined {
    const row = this.db.get('SELECT * FROM fact_history WHERE section_id = ?', [sectionId]);
    return row ? rowToFactRecord(row) : undefined;
  }

  getAllSections(): FactRecord[] {
    const rows = this.db.all('SELECT * FROM fact_history ORDER BY section_id');
    return rows.map(rowToFactRecord);
  }

  close(): void {
    this.db.close();
  }
}

function rowToFactRecord(row: Record<string, unknown>): FactRecord {
  return {
    sectionId: row.section_id as string,
    facts: JSON.parse(row.facts as string),
    publishedAt: row.published_at as string,
  };
}
