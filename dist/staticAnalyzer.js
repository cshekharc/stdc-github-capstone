"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.StaticAnalyzer = void 0;
// Parses known dependency-manifest formats out of scanned repo files.
class StaticAnalyzer {
    analyzeDependencies(files) {
        const facts = [];
        for (const file of files) {
            if (file.path.endsWith('package.json')) {
                facts.push(...parsePackageJson(file));
            }
            else if (file.path.endsWith('requirements.txt')) {
                facts.push(...parseRequirementsTxt(file));
            }
        }
        return facts;
    }
}
exports.StaticAnalyzer = StaticAnalyzer;
function parsePackageJson(file) {
    let parsed;
    try {
        parsed = JSON.parse(file.content);
    }
    catch {
        // Malformed manifest is not fatal to the overall scan; simply yields no facts.
        return [];
    }
    const facts = [];
    for (const section of ['dependencies', 'devDependencies']) {
        const deps = parsed[section] ?? {};
        for (const [name, version] of Object.entries(deps)) {
            facts.push({ name, version, source: file.path });
        }
    }
    return facts;
}
const REQUIREMENT_LINE = /^([A-Za-z0-9_.-]+)\s*(?:==|>=|<=|~=|>|<)\s*([A-Za-z0-9_.-]+)/;
function parseRequirementsTxt(file) {
    const facts = [];
    for (const rawLine of file.content.split('\n')) {
        const line = rawLine.trim();
        if (!line || line.startsWith('#')) {
            continue;
        }
        const match = line.match(REQUIREMENT_LINE);
        if (match) {
            facts.push({ name: match[1], version: match[2], source: file.path });
        }
    }
    return facts;
}
//# sourceMappingURL=staticAnalyzer.js.map