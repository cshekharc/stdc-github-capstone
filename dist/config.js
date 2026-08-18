"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.ConfigError = void 0;
exports.loadConfig = loadConfig;
class ConfigError extends Error {
    constructor(missingVars) {
        super(`Missing required environment variable(s): ${missingVars.join(', ')}`);
        this.name = 'ConfigError';
    }
}
exports.ConfigError = ConfigError;
const REQUIRED_ENV_VARS = ['GH_TOKEN', 'CONFLUENCE_TOKEN'];
function loadConfig(env = process.env) {
    const missing = REQUIRED_ENV_VARS.filter((key) => !env[key]?.trim());
    if (missing.length > 0) {
        throw new ConfigError(missing);
    }
    return {
        githubToken: env.GH_TOKEN,
        confluenceToken: env.CONFLUENCE_TOKEN,
    };
}
//# sourceMappingURL=config.js.map