import { FactHistoryStore } from './factHistoryStore';
import { DependencyFact } from './staticAnalyzer';
export type FactStatus = 'verified' | 'not_found' | 'regression';
export interface ClassifiedFact {
    name: string;
    version: string;
    source: string;
    status: FactStatus;
}
export declare class FactValidator {
    private readonly historyStore;
    constructor(historyStore: Pick<FactHistoryStore, 'getLastPublishedFacts'>);
    validate(sectionId: string, staticFacts: DependencyFact[], llmFacts: DependencyFact[]): ClassifiedFact[];
}
