import { ClassifiedFact } from './factValidator';
export interface PullRequestCreator {
    createPullRequest(params: {
        owner: string;
        repo: string;
        title: string;
        head: string;
        base: string;
        body: string;
    }): Promise<{
        url: string;
        number: number;
    }>;
}
export declare class HumanReviewGate {
    private readonly prCreator;
    constructor(prCreator: PullRequestCreator);
    openReviewPr(owner: string, repo: string, runId: string, facts: ClassifiedFact[], base?: string): Promise<{
        url: string;
        number: number;
    }>;
}
export declare function formatDraft(facts: ClassifiedFact[]): string;
