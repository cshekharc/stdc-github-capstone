import { ClassifiedFact } from './factValidator';
import { RetryOptions } from './retry';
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
    private readonly retry;
    constructor(prCreator: PullRequestCreator, retryOptions?: RetryOptions);
    openReviewPr(owner: string, repo: string, runId: string, facts: ClassifiedFact[], base?: string): Promise<{
        url: string;
        number: number;
    }>;
}
export declare function formatDraft(facts: ClassifiedFact[]): string;
