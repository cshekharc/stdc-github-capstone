import { ScannedFile } from './repositoryScanner';

export interface DependencyFact {
  name: string;
  version: string;
  source: string;
}

// Parses known dependency-manifest formats out of scanned repo files.
export class StaticAnalyzer {
  analyzeDependencies(files: ScannedFile[]): DependencyFact[] {
    const facts: DependencyFact[] = [];
    for (const file of files) {
      if (file.path.endsWith('package.json')) {
        facts.push(...parsePackageJson(file));
      } else if (file.path.endsWith('requirements.txt')) {
        facts.push(...parseRequirementsTxt(file));
      }
    }
    return facts;
  }
}

function parsePackageJson(file: ScannedFile): DependencyFact[] {
  let parsed: Record<string, unknown>;
  try {
    parsed = JSON.parse(file.content);
  } catch {
    // Malformed manifest is not fatal to the overall scan; simply yields no facts.
    return [];
  }

  const facts: DependencyFact[] = [];
  for (const section of ['dependencies', 'devDependencies'] as const) {
    const deps = (parsed[section] as Record<string, string> | undefined) ?? {};
    for (const [name, version] of Object.entries(deps)) {
      facts.push({ name, version, source: file.path });
    }
  }
  return facts;
}

const REQUIREMENT_LINE = /^([A-Za-z0-9_.-]+)\s*(?:==|>=|<=|~=|>|<)\s*([A-Za-z0-9_.-]+)/;

function parseRequirementsTxt(file: ScannedFile): DependencyFact[] {
  const facts: DependencyFact[] = [];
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
