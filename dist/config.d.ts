export interface AppConfig {
    githubToken: string;
    confluenceToken: string;
    confluenceBaseUrl: string;
    targetRepoOwner: string;
    targetRepoName: string;
    targetBranch: string;
    templatePageId: string;
    targetPageId: string;
    dbPath: string;
    factHistoryPath: string;
}
export declare class ConfigError extends Error {
    constructor(missingVars: string[]);
}
export declare function loadConfig(env?: NodeJS.ProcessEnv): AppConfig;
