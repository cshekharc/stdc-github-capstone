export interface FactRecord {
    sectionId: string;
    facts: Record<string, unknown>;
    publishedAt: string;
}
export declare class FactHistoryStore {
    private readonly db;
    constructor(filePath: string);
    recordPublishedFacts(sectionId: string, facts: Record<string, unknown>): FactRecord;
    getLastPublishedFacts(sectionId: string): FactRecord | undefined;
    getAllSections(): FactRecord[];
    close(): void;
}
