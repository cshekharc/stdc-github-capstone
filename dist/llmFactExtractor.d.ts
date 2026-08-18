import { ScannedFile } from './repositoryScanner';
import { DependencyFact } from './staticAnalyzer';
export interface LLMClient {
    complete(prompt: string): Promise<string>;
}
export declare class LLMFactExtractor {
    private readonly llmClient;
    constructor(llmClient: LLMClient);
    extractDependencyFacts(files: ScannedFile[]): Promise<DependencyFact[]>;
}
