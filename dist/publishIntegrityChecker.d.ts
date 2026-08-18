import { MergedSection } from './sectionMerger';
import { ClassifiedFact } from './factValidator';
export interface IntegrityCheckResult {
    passed: boolean;
    violations: string[];
}
export declare class PublishIntegrityChecker {
    check(sections: MergedSection[], factsBySection: Record<string, ClassifiedFact[]>): IntegrityCheckResult;
}
