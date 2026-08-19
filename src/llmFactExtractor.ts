import { ScannedFile } from './repositoryScanner';
import { DependencyFact } from './staticAnalyzer';

export interface LLMClient {
  complete(prompt: string): Promise<string>;
}

// Extracts dependency facts from scanned code via an LLM, complementing the
// Static Analyzer for formats/cases manifest parsing alone can't determine.
export class LLMFactExtractor {
  constructor(private readonly llmClient: LLMClient) {}

  async extractDependencyFacts(files: ScannedFile[]): Promise<DependencyFact[]> {
    if (files.length === 0) {
      return [];
    }
    // On LLM API error (rate limit, outage, auth) degrade to no LLM facts rather
    // than aborting the run. Fact Validator will then mark any LLM-only facts as
    // Not Found, making the degradation visible to the human reviewer (Option A,
    // per architecture.md).
    let response: string;
    try {
      response = await this.llmClient.complete(buildPrompt(files));
    } catch {
      return [];
    }
    return parseResponse(response);
  }
}

function buildPrompt(files: ScannedFile[]): string {
  const fileBlocks = files.map((f) => `--- ${f.path} ---\n${f.content}`).join('\n\n');
  return (
    'Extract dependency name/version facts as a JSON array of ' +
    '{"name": string, "version": string, "source": string} from the following files:\n\n' +
    fileBlocks
  );
}

// Malformed/unparseable LLM output degrades to no facts rather than throwing,
// so one bad extraction doesn't fail the whole pipeline run.
function parseResponse(raw: string): DependencyFact[] {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return [];
  }

  if (!Array.isArray(parsed)) {
    return [];
  }
  return parsed.filter(isDependencyFact);
}

function isDependencyFact(value: unknown): value is DependencyFact {
  const fact = value as Partial<DependencyFact>;
  return (
    typeof fact === 'object' &&
    fact !== null &&
    typeof fact.name === 'string' &&
    typeof fact.version === 'string' &&
    typeof fact.source === 'string'
  );
}
