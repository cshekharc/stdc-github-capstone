export interface AppConfig {
    githubToken: string;
    confluenceToken: string;
}
export declare class ConfigError extends Error {
    constructor(missingVars: string[]);
}
export declare function loadConfig(env?: NodeJS.ProcessEnv): AppConfig;
