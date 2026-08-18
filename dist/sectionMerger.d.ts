import { TemplateSection } from './templateIngestionService';
import { ClassifiedFact } from './factValidator';
export interface MergedSection {
    id: string;
    heading: string;
    contentXhtml: string;
    changed: boolean;
}
export declare class SectionMerger {
    merge(sections: TemplateSection[], factsBySection: Record<string, ClassifiedFact[]>): MergedSection[];
}
