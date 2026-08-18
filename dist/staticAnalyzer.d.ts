import { ScannedFile } from './repositoryScanner';
export interface DependencyFact {
    name: string;
    version: string;
    source: string;
}
export declare class StaticAnalyzer {
    analyzeDependencies(files: ScannedFile[]): DependencyFact[];
}
