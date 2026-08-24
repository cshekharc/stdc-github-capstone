# Architecture: Automated Documentation Sync Pipeline

**Phase:** 2 — Architecture
**Date:** 2026-08-24
**Status:** Draft — awaiting human approval

Requirement traceability: every design decision cites the FR/NFR that drives it.
"Not Found" or "ASSUMPTION" flags appear where a decision requires clarification
before implementation begins.

---

## 1. Summary

The Automated Documentation Sync pipeline is a deterministic, event-driven
GitHub Actions system that keeps exported-function documentation (in local
`docs/*.md` Markdown files and in Confluence Cloud pages) consistent with
the TypeScript source in `src/`. It triggers on every PR merged to `main`,
detects which exported functions changed, locates the matching documentation
section for each, compares only that section against the current source
(never the whole file), regenerates stale sections via character-offset
string-splice, and opens a single consolidated GitHub PR for human review.
No documentation change is ever applied without explicit human approval.

The system consists of **two independent GitHub Actions workflows**:

- **Workflow 1 (`doc-sync.yml`)** — fires on merge to `main`; detects drift,
  writes Confluence content as **unpublished drafts only**, commits regenerated
  `docs/*.md` changes to a `docs/sync-<timestamp>` branch, and opens a PR.
- **Workflow 2 (`doc-sync-publish.yml`)** — fires when a `docs/sync-*` PR is
  itself merged; publishes the Confluence drafts previously recorded in the
  PR body. This is the gate that satisfies NFR-7: Confluence pages are never
  published before a human has reviewed and merged the doc-sync PR.

All content generation is mechanical string manipulation derived from the
TypeScript source. No LLM is involved in the runtime pipeline.

---

## 2. Alternatives Considered

### Option A — Monolithic CLI Script

All pipeline stages live in a single `src/pipeline.ts` file. No internal
module boundaries. A top-level `main()` function calls each stage in sequence.

### Option B — AI Agent with MCP Tools

Replace the TypeScript pipeline with a Claude agent session. The agent uses
the GitHub MCP server and the Confluence MCP server to perform each action
through natural-language tool calls during a single GitHub Actions step.

### Option C — Modular TypeScript Pipeline (Recommended)

A set of narrowly focused TypeScript modules, each with one responsibility,
coordinated by a thin `PipelineOrchestrator`. All content generation is a
pure function of parsed source data. No LLM is invoked at runtime.

### Comparative Analysis

| Evaluation Criterion | Option A: Monolith | Option B: AI Agent | Option C: Modular Pipeline |
|---|---|---|---|
| **NFR-5 Unit testability** | No seam between concerns; untestable in isolation | No — cannot write deterministic unit tests against an LLM | Yes — each module is independently testable with Vitest |
| **FR-5 / AC-3 Determinism** | Yes — pure code | No — LLM may paraphrase, hallucinate, or truncate | Yes — pure function of source signature + JSDoc |
| **NFR-3 Atomic rollback** | Rollback logic is tangled with business logic; fragile | LLM controls sequence; no compensating-transaction guarantee | Each module registers an undo before mutating; LIFO rollback in orchestrator |
| **NFR-4 Maintainability** | Single large file accumulates edge-case handlers | Tool schema changes can silently break behaviour | Adding a new doc target changes only one module |
| **NFR-2 Secret safety** | Acceptable if discipline is maintained | High risk — secrets injected as env vars could appear in generated text | Controlled — `redactSecrets` applied at all stdout emission points |
| **NFR-1 Performance (5 min)** | Acceptable | Unpredictable — LLM latency and token limits vary | Bounded — per-call timeouts + workflow `timeout-minutes: 5` guard |
| **FR-12 Staleness summary isolation** | Can be implemented but easily violated | Not deterministically enforceable | Explicit interface boundary; regenerator receives only `StalenessReport` |
| **FR-3 / FR-4 Section-scoped comparison** | Must be enforced by developer discipline | MCP tool calls operate on whole pages by default | Enforced structurally: `DocLocator` returns character-offset-bounded `DocSection` |

**Option A rejected** because it violates NFR-5 (no seam for independent unit
testing) and NFR-3 (rollback logic cannot be isolated from business logic
without recreating the module structure of Option C).

**Option B rejected** because the task is purely mechanical (extract signature
→ splice section), provides no benefit from language understanding, and
introduces non-determinism that violates FR-5 and AC-3. LLM token limits risk
silent truncation on large files. Deterministic unit testing (NFR-5) is
impossible against an LLM. Secrets injected via environment variables could
leak into generated prose, violating NFR-2.

**Option C adopted** for all reasons listed in the table.

---

## 3. Recommended Architecture

### Narrative

The pipeline is a pure Node.js TypeScript process; there is no daemon or
persistent service. GitHub Actions provides the execution environment,
dependency injection via environment variables, and the 5-minute timeout
guard (NFR-1).

**Two workflow boundary:** Confluence pages must not be published before the
human has reviewed the diff (NFR-7). Workflow 1 therefore writes only
**unpublished drafts** and embeds the page IDs in the PR body inside a
machine-readable HTML comment. Workflow 2 reads that comment and publishes
the drafts only after the PR is merged. This design satisfies both NFR-7 and
NFR-3: if Workflow 1 rolls back, no live Confluence content is altered.

**Strict section-scoping:** `DocLocator` returns a `DocSection` containing
character offsets (`sectionStartOffset`, `sectionEndOffset`) that bound the
exact section in the raw file string. `DriftComparator` and
`SectionRegenerator` operate only on `section.sectionContent` and those
offsets. No component ever reads outside the section boundaries of the target
file or page (FR-3, FR-4, FR-9).

**FR-12 handoff:** After all comparisons complete, `DriftComparator` produces
a `StalenessReport` — an array of `StalenessEntry` objects, one per modified
function with an existing doc section. Each entry carries the matched
`DocSection` (with offsets), the `ExportedFunction` (with current signature
and JSDoc), and a typed `discrepancyType`. `SectionRegenerator` consumes only
this report; it does not re-read source files or re-run comparisons to
determine what requires regeneration (FR-12).

**Rollback:** `RollbackManager` maintains a LIFO stack of undo closures. Every
component registers its undo **before** performing the mutation (the
register-then-mutate invariant). On any unhandled error,
`PipelineOrchestrator` calls `rollback()`, which executes all closures in
reverse order without aborting on individual undo failures (NFR-3).

### Mermaid Diagram

```mermaid
flowchart TD
    GA["GitHub Actions<br/>doc-sync.yml<br/>(on PR merged to main)"]
    GA2["GitHub Actions<br/>doc-sync-publish.yml<br/>(on docs/sync-* PR merged)"]

    subgraph wf1["Workflow 1 — doc-sync pipeline (src/)"]
        PO["PipelineOrchestrator<br/>src/pipeline.ts"]
        TV["TriggerValidator<br/>src/trigger-validator.ts"]
        DD["DriftDetector<br/>src/drift-detector/index.ts"]
        DL["DocLocator<br/>src/doc-locator/index.ts"]
        DC["DriftComparator<br/>src/drift-comparator.ts"]
        SR["SectionRegenerator<br/>src/regenerator/index.ts"]
        CP["ConfluencePublisher<br/>src/confluence-publisher/index.ts"]
        GP["GitPublisher<br/>src/git-publisher/index.ts"]
        RM["RollbackManager<br/>src/rollback-manager.ts<br/>(cross-cutting)"]
    end

    subgraph wf2["Workflow 2 — Confluence publish (src/)"]
        CPW["ConfluencePublish<br/>src/confluence-publish.ts"]
    end

    GH["GitHub REST API<br/>(Octokit)"]
    CF["Confluence Cloud<br/>REST API v2"]
    FS["docs/*.md<br/>(local filesystem)"]

    GA --> PO
    PO --> TV
    TV -->|"1. validate merge event<br/>2. idempotency check<br/>3. pre-flight Confluence validation"| GH
    TV -->|"pre-flight: count headings"| CF
    PO --> DD
    DD -->|"git show SHA^1:file<br/>ts-morph in-memory parse"| FS
    DD -->|"ExportedFunction[]"| PO
    PO --> DL
    DL -->|"remark AST, character offsets"| FS
    DL -->|"direct page fetch by page ID<br/>(no CQL, no title search)"| CF
    DL -->|"DocSection per function"| PO
    PO --> DC
    DC -->|"StalenessReport (FR-12 handoff)"| PO
    PO --> SR
    SR -->|"consumes StalenessReport only<br/>(no re-read, no re-parse)"| PO
    PO --> CP
    CP -->|"PUT status=draft only<br/>(published page unchanged)"| CF
    CP -->|"register undo BEFORE write"| RM
    PO --> GP
    GP -->|"branch + commit + push + PR"| GH
    GP -->|"write docs/*.md files"| FS
    GP -->|"register undo BEFORE each mutation"| RM
    PO -->|"on any error"| RM
    RM -->|"git branch -D / push --delete"| GH
    RM -->|"fs.writeFile(capturedOriginalContent)"| FS
    RM -->|"PUT original content status=current"| CF

    GA2 -->|"docs/sync-* PR merged"| CPW
    CPW -->|"GET PR body, parse doc-sync-meta"| GH
    CPW -->|"allowlist check then PUT status=current"| CF
```

---

## 4. Component Descriptions

| Component | Module | Responsibility | Inputs | Outputs |
|---|---|---|---|---|
| **PipelineOrchestrator** | `src/pipeline.ts` | Top-level sequencer; owns the outer try/catch that triggers rollback on any unhandled error; applies `redactSecrets` to all stdout | GitHub Actions env vars; no direct file I/O at this level | `PipelineResult` JSON on stdout; non-zero exit + structured error log on failure |
| **TriggerValidator** | `src/trigger-validator.ts` | Validates the event is a merged PR; performs idempotency check (FR-10); runs pre-flight Confluence heading validation; extracts changed-file list | `GITHUB_EVENT_PATH`, `GITHUB_SHA`, `GITHUB_REPOSITORY`, `GITHUB_TOKEN`, `CONFLUENCE_PAGE_ID` | `TriggerContext` (mergeSha, baseSha, changedFiles, owner, repo) |
| **DriftDetector** | `src/drift-detector/index.ts` | For each changed `.ts` file, fetches base version via `git show SHA^1:file` and head version from disk; uses in-memory `ts-morph` projects to extract exported function signatures and JSDoc; classifies each as `added` or `modified`; deduplicates TypeScript overloads | `changedFilePaths: string[]`, `sha: string` | `ExportedFunction[]` — one entry per modified or added function |
| **DocLocator** | `src/doc-locator/index.ts` | Locates the documentation section for a function name in `docs/*.md` (via remark AST, returning character offsets) and in Confluence (via direct page-ID fetch); resolves scaffold target for new functions via `resolveScaffoldTarget(sourceFilePath)` — a three-step heuristic: (1) if `docs/<basename>.md` exists (where `<basename>` is the TypeScript file name without the `.ts` extension), return that path; (2) else if `docs/<dirname>.md` exists (where `<dirname>` is the immediate parent directory name of the source file), return that path; (3) else return the value of `DOCS_DEFAULT_FILE` env var, or `docs/api.md` if unset. A function for which all three steps fail (i.e., `DOCS_DEFAULT_FILE` resolves to a non-existent path) is treated as `not-found` for scaffolding and listed under Known Limitations. | `functionName: string`, `sourceFilePath: string` | `DocSection` per target — includes `sectionStartOffset` / `sectionEndOffset`; or `target: 'not-found'` sentinel |
| **DriftComparator** | `src/drift-comparator.ts` | Pure function; renders the canonical section form for a function and compares it (whitespace-normalised) against the located section content; produces a typed staleness judgment including discrepancy type | `ExportedFunction`, `DocSection` | `ComparisonResult` (`stale` | `current` | `not-found`) with `discrepancyType` for stale entries |
| **SectionRegenerator** | `src/regenerator/index.ts` | Consumes `StalenessReport`; for each stale entry produces replacement Markdown or Confluence XHTML using a character-offset string-splice; never calls `remark-stringify` on unchanged content; generates scaffold sections for added functions | `StalenessReport`, raw file string for splice | Updated file string (Markdown or XHTML) |
| **ConfluencePublisher** | `src/confluence-publisher/index.ts` | Thin typed wrapper around Confluence REST API v2; exposes `fetchPage`, `writeDraft` (status=draft only), and `revertToPublished`; registers undo closures before each write | `pageId`, updated XHTML, current version, `RollbackManager` | Confirmation log; undo closure on `RollbackManager` stack |
| **GitPublisher** | `src/git-publisher/index.ts` | Creates `docs/sync-<timestamp>` branch; writes `docs/*.md` files to disk; stages, commits, pushes; opens the doc-sync PR via Octokit with the structured PR body | Affected function names, `PipelineResult`, `RollbackManager` | PR URL; undo closures for branch deletion and file restoration |
| **RollbackManager** | `src/rollback-manager.ts` | Maintains a LIFO stack of `RollbackEntry` closures; on `rollback()` iterates the stack in reverse, awaiting each undo; catches and logs individual undo failures without aborting remaining undos (NFR-3) | `RollbackEntry` registrations from every mutating component | Resolves after all undos have been attempted |
| **ConfluencePublish** | `src/confluence-publish.ts` | Workflow 2 entry point; reads merged PR body via GitHub API; parses `doc-sync-meta` block; validates each page ID against the allowlist (`docs/confluence-map.json` + `CONFLUENCE_PAGE_ID`); publishes each allowlisted draft page | `GITHUB_PR_NUMBER`, Confluence credentials | Structured publish log per page; non-zero exit on fatal parse error |

---

## 5. Data Flow

This section maps each step to the requirement(s) it satisfies. Steps are
executed sequentially in a single Node.js process unless noted otherwise.

**Step 1 — Workflow trigger (FR-1)**
GitHub Actions fires `doc-sync.yml` on the `pull_request` event with activity
type `closed`. The `if: github.event.pull_request.merged == true` guard
filters out non-merge closes. The job declares `timeout-minutes: 5` (NFR-1
enforcement). The runner exposes `GITHUB_SHA` (merge commit), `GITHUB_REPOSITORY`,
and `GITHUB_EVENT_PATH`.

**Step 2 — Pre-flight validation (FR-10, NFR-7)**
`TriggerValidator` performs three read-only checks before any mutation:

1. **Merge event check** — reads `GITHUB_EVENT_PATH`, asserts
   `pull_request.merged === true`; exits 1 with `{ error: "NOT_A_MERGED_PR" }`
   otherwise.

2. **Idempotency check (FR-10)** — paginates open PRs; client-filters to those
   whose `head.ref` starts with `docs/sync-`; checks bodies for
   `Triggered-by: <GITHUB_SHA>`. If a duplicate is found, exits 0 with
   `{ skipped: true, reason: "DUPLICATE_PR" }`. No second PR is opened.

3. **Confluence pre-flight** — fetches the configured Confluence page and counts
   heading elements at `CONFLUENCE_HEADING_LEVEL` (default `h2`). If the body
   is non-empty and zero headings are found, exits 1 with
   `{ error: "CONFLUENCE_PARSE_VALIDATION_FAILED" }`. This prevents every
   Confluence function from being silently classified `not-found` due to an
   XHTML format mismatch.

**Step 3 — Changed-file list** — `TriggerValidator` calls
`GET /repos/{owner}/{repo}/commits/{sha}` via Octokit and filters returned
files to `src/**/*.ts`. The result is the `changedFiles` field of
`TriggerContext`.

**Step 4 — Drift detection (FR-2)**
`DriftDetector` receives `changedFiles` and `mergeSha`. For each `.ts` file:
- Fetches the base version via `git show ${sha}^1:<filePath>` (requires
  `fetch-depth: 0` in the workflow checkout step, so `SHA^1` is available).
- Reads the head version from disk.
- Parses both versions into independent in-memory `ts-morph` projects (no
  temporary files written).
- Classifies each head function as `added` (absent in base) or `modified`
  (present in both, with signature or JSDoc differing). Unchanged functions
  are discarded.
- **Overload deduplication:** multiple declarations with the same name are
  collapsed; only the last declaration (implementation signature) is emitted.

Output: `ExportedFunction[]`.

**Step 5 — Section location (FR-3)**
For each function in `ExportedFunction[]`, `DocLocator` searches two targets:

- **Markdown:** iterates `docs/**/*.md` via `glob`; parses each file with
  `remark` into an mdast; finds the first `##`-level heading whose text
  exactly equals the function name; records `sectionStartOffset` (byte offset
  of the heading) and `sectionEndOffset` (byte offset of the next
  same-or-higher heading, or end of file). **No content outside the section
  boundaries is read or evaluated** (FR-4).

- **Confluence:** resolves the page ID from `docs/confluence-map.json` keyed
  on `sourceFilePath`, falling back to `CONFLUENCE_PAGE_ID` env var. Fetches
  `GET /wiki/api/v2/pages/{id}?body-format=storage`; scans the XHTML for
  heading elements matching the function name; records analogous character
  offsets.

If no match is found in either target, returns a `DocSection` with
`target: 'not-found'` and `sectionContent: ''`.

**Step 6 — Staleness comparison (FR-4, FR-12)**
`DriftComparator.compareDrift(fn, section)` is called for each
`(ExportedFunction, DocSection)` pair:

- Renders the canonical section form from `fn.signature` and `fn.jsdoc`.
- Normalises both expected and actual content (trim, collapse 3+ consecutive
  newlines to 2).
- Returns `'not-found'` when `section.target === 'not-found'`.
- Returns `'current'` when normalised strings are equal.
- Returns `'stale'` when they differ; also computes `discrepancyType`
  (`'signature-drift'` | `'doc-comment-drift'` | `'both'`).

After all comparisons, the pipeline assembles a `StalenessReport` — an array
of `StalenessEntry` objects, one per **modified** function (FR-2(a)) that has
an existing doc section. Each entry embeds the matched `DocSection` (with
offsets) and `ExportedFunction` (with current signature and JSDoc).

**THIS IS THE FR-12 HANDOFF POINT.** The `StalenessReport` is the sole input
the regeneration step receives for determining which sections to update.
`SectionRegenerator` does not re-read source files and does not re-run
comparisons to decide what to regenerate (FR-12).

**Step 7 — Sync branch creation (FR-6)**
`GitPublisher.createSyncBranch(timestamp, rollback)`:
1. Registers `git checkout main && git branch -D docs/sync-<ts>` undo (local
   cleanup — `git checkout main` must precede `git branch -D` to avoid "Cannot
   delete the branch you are currently on" when rollback fires while the process
   is on the sync branch; `git branch -D` on the currently-checked-out branch
   always fails).
2. Calls `git checkout -b docs/sync-<timestamp>` (UTC ISO timestamp,
   e.g. `docs/sync-20260820T143000Z`).
3. Pre-registers `git push origin --delete docs/sync-<ts>` undo (remote
   cleanup, in case a later push succeeds before a failure occurs).

Both undo registrations happen **before** the corresponding mutations
(register-then-mutate invariant, NFR-3).

**Step 8 — Content regeneration (FR-5, FR-9, FR-11)**
`SectionRegenerator` iterates the `StalenessReport`:

- For each `stale` entry:
  - For a **Markdown** section: reads the raw file, performs a string-splice
    — `rawFile.slice(0, sectionStartOffset) + newSection + rawFile.slice(sectionEndOffset)`.
    All bytes outside `[sectionStartOffset, sectionEndOffset)` are preserved
    byte-for-byte (AC-3, FR-9). `remark-stringify` is never called.
  - For a **Confluence** section: same splice on the XHTML string; no XHTML
    re-serializer is invoked on unchanged content.

For `added` functions (FR-11), `DocLocator.resolveScaffoldTarget(sourceFilePath)` first determines the target file using the three-step heuristic: (1) if `docs/<basename>.md` exists (where `<basename>` is the TypeScript file name without the `.ts` extension), return that path; (2) else if `docs/<dirname>.md` exists (where `<dirname>` is the immediate parent directory name of the source file), return that path; (3) else return the value of `DOCS_DEFAULT_FILE` env var, or `docs/api.md` if unset. A function for which all three steps fail (i.e., `DOCS_DEFAULT_FILE` resolves to a non-existent path) is treated as `not-found` for scaffolding and listed under Known Limitations. For a resolved target, `SectionRegenerator.buildScaffoldSection` builds a skeleton section:
- Markdown heading `## functionName`
- TypeScript fenced code block containing the signature
- JSDoc body text

For modified functions with `target: 'not-found'` (FR-8): no section is
created; the function name is recorded in `PipelineResult.notFound` for the
PR description.

**Step 9 — File writes and Confluence draft writes**
`GitPublisher.writeDocFile(path, content, rollback)`: captures the original file
content via `fs.readFile` at registration time and registers
`fs.writeFile(path, capturedOriginalContent)` undo before writing the new content.
The undo does NOT use `git checkout HEAD -- <path>` because after `commitAndPush()`
executes, HEAD points to the new commit and `git checkout HEAD -- <file>` would
restore the committed new content, making the undo a no-op for any failure that
occurs after the commit step. Capturing the raw bytes at registration time is
immune to HEAD-drift.

`ConfluencePublisher.writeDraft(pageId, updatedXhtml, currentVersion, rollback)`:
1. Fetches the current page body (for the undo closure).
2. Registers a undo (`PUT /wiki/api/v2/pages/{id}` with original content and
   `status: "current"`) before issuing the draft write.
3. Issues `PUT /wiki/api/v2/pages/{id}` with `status: "draft"` and
   `version.number: currentVersion + 1`. The **published page is unchanged**;
   readers continue to see the prior version (NFR-7).

**Step 10 — Commit and PR (FR-6, FR-7, NFR-6)**
`GitPublisher.commitAndPush(affectedFunctions, triggerSha)`:
- `git add docs/`
- `git commit -m "docs: sync documentation for <fn1>, <fn2>, …"`
- `git push origin docs/sync-<timestamp> --set-upstream`

`GitPublisher.createPR(result)` opens one PR (FR-10) with:
- `base: main`, `head: docs/sync-<timestamp>`, no `reviewers` (FR-6)
- Body includes `Triggered-by: <mergeSha>` (NFR-6), lists of regenerated and
  scaffolded functions, Known Limitations for `notFound` functions (FR-8), and
  `<!-- doc-sync-meta: {"triggerSha":"...","confluenceDrafts":[...]} -->` for
  Workflow 2.

**Step 11 — Error path (NFR-3)**
On any unhandled error in steps 1–10:
1. `PipelineOrchestrator.catch` calls `RollbackManager.rollback()`.
2. Rollback executes all registered undos in LIFO order.
3. All output strings are passed through `redactSecrets`.
4. Process exits with code 1.

**Step 12 — Confluence publish (NFR-7) — Workflow 2**
`doc-sync-publish.yml` fires when a `docs/sync-*` PR is merged. `ConfluencePublish`:
1. Fetches the merged PR body via `GET /repos/{owner}/{repo}/pulls/{number}`.
2. Parses `<!-- doc-sync-meta: {...} -->` and extracts `confluenceDrafts`.
3. Validates each page ID against the allowlist (`docs/confluence-map.json`
   values + `CONFLUENCE_PAGE_ID` env var). Skips any non-allowlisted ID.
4. For each allowlisted ID: `GET /wiki/api/v2/pages/{id}` to verify
   `status === "draft"` before proceeding.
5. `PUT /wiki/api/v2/pages/{id}` with `status: "current"` and
   `version.number: currentVersion + 1` to publish.

No rollback is registered here; the human has approved the changes by merging
the PR.

---

## 6. Key Data Structures

The following types cross at least two module boundaries. No component may
change their structural shape without updating this document.

```typescript
/**
 * A single exported TypeScript function extracted from the diff (FR-2).
 *
 * Overloads are deduplicated: the last declaration (implementation signature)
 * is canonical; overload-only signatures are not emitted.
 */
export interface ExportedFunction {
  /** Function name as it appears in source — exact match for heading search. */
  name: string;
  /**
   * Full TypeScript implementation signature (excluding body), e.g.
   * "export function parse(input: string | Buffer): number".
   */
  signature: string;
  /** JSDoc body with delimiters and leading " * " stripped. Empty string if absent. */
  jsdoc: string;
  /** Repo-relative source file path, e.g. "src/utils.ts". */
  sourceFilePath: string;
  /** 'added' if absent in base commit; 'modified' if present but signature/JSDoc changed. */
  changeType: 'added' | 'modified';
}

/**
 * A documentation section located by DocLocator (FR-3).
 *
 * Character offsets address the raw file string so SectionRegenerator can
 * perform a string-splice without re-serializing unchanged content (FR-5, AC-3).
 * When target === 'not-found', all optional fields are absent and sectionContent is ''.
 */
export interface DocSection {
  functionName: string;
  /** 'markdown' | 'confluence' | 'not-found' */
  target: 'markdown' | 'confluence' | 'not-found';
  /** Repo-relative path to the Markdown file (target === 'markdown'). */
  markdownFilePath?: string;
  /** Numeric Confluence page ID string (target === 'confluence'). */
  confluencePageId?: string;
  /** Confluence page title — for PR display only; not used for lookup. */
  confluencePageTitle?: string;
  /** Current published Confluence page version; draft written at this + 1. */
  confluenceVersionNumber?: number;
  /**
   * Byte offset in the raw file string of the first character of the heading line.
   * Splice: raw.slice(0, sectionStartOffset) + newContent + raw.slice(sectionEndOffset)
   */
  sectionStartOffset?: number;
  /**
   * Exclusive byte offset of the first character of the next same-or-higher heading.
   * The splice removes raw.slice(sectionStartOffset, sectionEndOffset).
   */
  sectionEndOffset?: number;
  /** Raw section content (heading + body). Empty string when target === 'not-found'. */
  sectionContent: string;
}

/**
 * Judgment returned by DriftComparator for a (ExportedFunction, DocSection) pair.
 * 'not-found' means no doc section exists; 'current' means the section matches;
 * 'stale' means the section exists but has drifted.
 */
export type ComparisonResult = 'stale' | 'current' | 'not-found';

/**
 * FR-12: One entry in the staleness summary, produced after all DriftComparator
 * calls complete for modified functions (FR-2(a)) that have an existing doc section.
 *
 * This interface carries both the DocSection (with character offsets) and the
 * ExportedFunction (with current signature and JSDoc) so that SectionRegenerator
 * can produce all output purely from this entry — without re-reading source files
 * or re-running comparisons (FR-12 isolation constraint).
 */
export interface StalenessEntry {
  /** Exact function name, matching fn.name and section.functionName. */
  functionName: string;
  /** The located DocSection; carries character offsets for the splice. */
  section: DocSection;
  /** The parsed ExportedFunction; carries current signature and JSDoc. */
  fn: ExportedFunction;
  /** 'stale' if section content drifted from source; 'current' if up to date. */
  status: 'stale' | 'current';
  /**
   * Set only when status === 'stale'.
   * 'signature-drift' — code block does not match current signature (FR-4(a)).
   * 'doc-comment-drift' — prose does not reflect current JSDoc (FR-4(b)).
   * 'both' — both aspects drifted.
   */
  discrepancyType?: 'signature-drift' | 'doc-comment-drift' | 'both';
}

/**
 * FR-12: The complete staleness summary produced by the comparison pass.
 * This array is the SOLE input the SectionRegenerator uses to determine
 * which sections to update. FR-5 must not re-read documentation files or
 * re-parse source files to make that determination.
 *
 * Contains one entry per modified function (FR-2(a)) that has an existing
 * doc section. Added functions (FR-2(b)) and not-found functions are tracked
 * separately in PipelineResult.scaffolded and PipelineResult.notFound.
 */
export type StalenessReport = StalenessEntry[];

/**
 * One undoable operation registered with RollbackManager.
 *
 * INVARIANT: the undo closure MUST be pushed onto the stack immediately BEFORE
 * the corresponding mutation is performed (register-then-mutate). Closures must
 * capture all pre-mutation state at registration time, not lazily on execution.
 */
export interface RollbackEntry {
  /** Human-readable description for the error log on undo failure. */
  description: string;
  /**
   * Executes the undo. Must be idempotent (calling twice must not cause
   * additional side effects beyond the first invocation).
   */
  undo: () => Promise<void>;
}

/**
 * Final structured result emitted by PipelineOrchestrator on success.
 * When skipped === true (FR-10 idempotency early-exit), all arrays are empty
 * and prUrl is null.
 */
export interface PipelineResult {
  /** SHA of the merge commit that triggered the pipeline run (NFR-6). */
  triggerCommitSha: string;
  /** Functions whose existing doc sections were regenerated. */
  regenerated: Array<{ name: string; target: 'markdown' | 'confluence'; location: string }>;
  /** Newly added functions for which skeleton sections were scaffolded (FR-11). */
  scaffolded: Array<{ name: string; target: 'markdown' | 'confluence'; location: string }>;
  /** Modified functions with no matching heading in any target (FR-8, Known Limitations). */
  notFound: Array<{ name: string; sourceFilePath: string }>;
  /** Confluence page IDs holding unpublished drafts; embedded in PR body for Workflow 2. */
  confluenceDraftPageIds: string[];
  /** URL of the opened doc-sync PR; null when skipped. */
  prUrl: string | null;
  /** True when the pipeline exited early on idempotency guard (FR-10). */
  skipped: boolean;
}
```

### Canonical Section Format

The canonical rendering used for both comparison (DriftComparator) and
generation (SectionRegenerator) is:

```
## functionName

```typescript
export function functionName(param: Type): ReturnType
```

JSDoc body text (stripped of /** */ delimiters and leading " * " prefixes).
```

Both sides of the comparison are whitespace-normalised (trim, collapse 3+ consecutive
newlines to 2) before the string equality check.

---

## 7. Tech Choices

Every choice below is justified against a specific requirement.

| Technology | Version | Requirement(s) | Justification |
|---|---|---|---|
| **TypeScript** | 5.x | CLAUDE.md (fixed) | Type-safe interfaces across all component boundaries; catches contract violations at compile time |
| **Node.js** | 20 LTS | CLAUDE.md (fixed) | LTS lifecycle; `fs/promises`, `Buffer`, and `AbortController` available natively |
| **ts-morph** | 22.x | FR-2 | High-level TypeScript Compiler API wrapper; extracts exported function signatures, JSDoc, and overload chains from in-memory source strings; the raw compiler API requires 3× boilerplate for the same extraction |
| **remark / remark-parse / unified** | 15.x / 11.x | FR-3, FR-4, AC-3 | Parses Markdown into an mdast AST with precise `position.start.offset` / `position.end.offset` metadata; enables exact section boundary detection without regex. `remark-stringify` is deliberately NOT used — unchanged content is preserved byte-for-byte. `marked` was considered and rejected because it lacks AST position metadata |
| **@octokit/rest** | 20.x | FR-6, FR-7, FR-10 | Official GitHub REST API TypeScript client; full type coverage for PR creation, listing, push, and branch operations; supports AbortController for per-call timeout (NFR-1) |
| **simple-git** | 3.x | FR-2, FR-6 | Type-safe Node.js git wrapper; `git show SHA^1:file` base-content fetching; `git checkout -b` branch creation; cleaner error handling than `child_process.exec` |
| **axios** | 1.x | FR-3, NFR-1, NFR-2 | Confluence REST API v2 HTTP client; `timeout` option applied per-call for NFR-1; `Authorization` header injected at construction time so the token is never passed as a function argument (defense-in-depth for NFR-2) |
| **glob** | 10.x | FR-3 | Resolves `docs/**/*.md` file paths at runtime; used by DocLocator for Markdown section search |
| **eslint-plugin-jsdoc** | 50.x | NFR-4 | Enforces `require-jsdoc` on all exported functions in `src/**/*.ts`; runs in CI via `npm run lint`; ensures DriftDetector always receives a non-empty `jsdoc` field |
| **Vitest** | 2.x | NFR-5 (fixed) | Fast in-process unit test runner; each module is independently testable; supports mocking for GitHub and Confluence API calls |
| **Playwright** | 1.x | NFR-5 (fixed) | API fixture-based e2e tests for the full trigger-to-PR flow against mock GitHub and Confluence servers |
| **GitHub Actions** | — | FR-1, NFR-1 | Trigger mechanism; environment variable injection; `timeout-minutes: 5` job-level guard enforces NFR-1; `contents: write` + `pull-requests: write` permissions for GitPublisher |

**Note on Confluence MCP:** FR-3 mentions "the configured Confluence MCP server."
The pipeline runs as an unattended Node.js process in GitHub Actions, not as an
interactive Claude session. Direct Confluence REST API v2 calls are used. If an
MCP bridge becomes required, only `ConfluencePublisher` needs to change (see
Assumption A-1 in the Risks section).

---

## 8. Error Handling & Rollback

This section covers NFR-3: no partial branch, no partial file, no partial Confluence
edit shall be left in an inconsistent state on failure.

### The Compensating Transaction Pattern

`RollbackManager` maintains an ordered LIFO stack of `RollbackEntry` closures.
The invariant enforced throughout the codebase is **register-then-mutate**:
the undo closure is pushed onto the stack immediately before — never after —
the mutation it undoes. This ensures the undo closure captures the
correct pre-mutation state even if the mutation itself throws synchronously.

On any unhandled error in `PipelineOrchestrator.run()`:
1. The outer `catch` block calls `RollbackManager.rollback()`.
2. `rollback()` iterates the stack in LIFO order, `await`-ing each `undo()`.
3. If an individual undo throws, the error is caught and logged; remaining
   undos continue to execute (no cascade abort).
4. After rollback, the structured error log (all strings through `redactSecrets`)
   is written to stderr and the process exits with code 1.

### Per-Mutation Undo Operations

| Mutation | Component | Undo Operation |
|---|---|---|
| `git checkout -b docs/sync-<ts>` (local branch) | GitPublisher | `git checkout main && git branch -D docs/sync-<ts>` — `git checkout main` must precede `git branch -D` because `git branch -D` on the currently-checked-out branch always fails with "Cannot delete the branch you are currently on." The `git checkout main` step is required first. |
| `git push origin docs/sync-<ts>` (remote branch) | GitPublisher | `git push origin --delete docs/sync-<ts>` |
| `writeFile(docs/foo.md, newContent)` (file pre-existed) | GitPublisher | `fs.writeFile(docs/foo.md, capturedOriginalContent)` — original content captured via `fs.readFile` at registration time, immune to HEAD state changes. After `commitAndPush()`, HEAD points to the new commit, so `git checkout HEAD -- <file>` restores the committed new content, not the original. Capturing content at registration time is the correct approach. For newly-created files (no prior content), the undo remains `fs.unlink`. |
| `writeFile(docs/api.md, '')` (file was absent, newly created) | GitPublisher | `fs.unlink(docs/api.md)` — registered before `writeFile`; checked via `existsSync` to guard against double-registration |
| `PUT /wiki/api/v2/pages/{id}` with `status: "draft"` | ConfluencePublisher | The rollback must send version `N` (the original published version) with `status: "current"` if `status: "draft"` creates a separate draft revision that does not advance the published version counter. Sending `N+1` when the published version counter did not advance results in HTTP 409 Conflict and a silently failed rollback. If a dedicated DELETE on the draft version is available (avoids version arithmetic entirely), it must be preferred. Empirical verification required before T-11 merges (see Assumption A-7). |

### Parse-Failure Isolation

A TypeScript parse error in `DriftDetector` for one source file terminates
that file's processing only. The error is logged and the file's functions are
added to `notFound`. Other changed files continue to be processed.

**Exception:** if `DriftDetector` cannot parse any file, the pipeline fails
before any mutation has occurred and no rollback is needed.

### Partial Confluence Failure

If `ConfluencePublisher` succeeds writing a draft for page A but fails for
page B:
- Page A's undo is already on the rollback stack (registered before the write).
- `rollback()` reverts page A by issuing `PUT` with the original content and
  `status: "current"`.
- Page B was never mutated (the failure happens before its write completes).
- The overall pipeline exits non-zero.

### Idempotency Guard (FR-10)

If a `docs/sync-*` PR already exists for the same merge SHA, the pipeline
exits 0 before registering any undo or performing any mutation. This is a
read-only early-exit; no rollback is triggered.

### Race Condition Acknowledgement

Two concurrent Actions runs for the same merge SHA can both pass the
idempotency check before either creates a PR (e.g., a manual UI re-run). The
result is two identical PRs. This is accepted as a low-probability edge case
(see Risk R-2). Both PRs contain identical content and the duplicate can be
closed manually.

---

## 9. Security Boundaries

This section covers NFR-2: no secrets, API tokens, or `.env` values shall be
written to `docs/`, to any Confluence page, to any commit, or to any PR
description or comment field.

### Environment Variable Isolation

All credentials are injected as GitHub Actions secrets and are available
exclusively as environment variables inside the runner. They are never:
- Passed as function arguments (which could appear in stack traces)
- Interpolated into log strings before `redactSecrets` is applied
- Written to any file in `docs/` (which is committed to the repository)
- Included in commit messages, branch names, PR titles, or PR descriptions

The `buildConfluenceAuthHeader(username, token)` utility encodes credentials
once at construction time in `ConfluencePublisher`. The resulting `Authorization`
header value is stored in a private field and is subject to `redactSecrets`
pattern 6 (Base64 blob ≥ 40 chars) before any emission.

### Secret Redaction at Emission Boundaries

`redactSecrets(text: string): string` is applied to **every string written to
stdout or stderr**, including structured JSON fields. Patterns are applied in
order; named-prefix patterns (1–5) run before the generic Base64 catch-all (6).

| # | Pattern | Secret type |
|---|---|---|
| 1 | `ghp_[A-Za-z0-9]{36,}` | GitHub personal access token (classic) |
| 2 | `ghs_[A-Za-z0-9]{36,}` | GitHub Actions runner token |
| 3 | `github_pat_[A-Za-z0-9_]{36,}` | GitHub fine-grained PAT |
| 4 | `ATATT[A-Za-z0-9+/=_-]{20,}` | Confluence Cloud API token |
| 5 | `Bearer\s+[A-Za-z0-9._-]{20,}` | Generic Bearer-header token |
| 6 | `[A-Za-z0-9+/]{40,}={0,2}` | Generic Base64 blob ≥ 40 chars (may produce false positives on long SHA hex strings; accepted) |

Each match is replaced with `[REDACTED]`. The primary control is never
injecting secrets into log strings at all; `redactSecrets` is defense-in-depth
at the serialization boundary.

### PR Body and Confluence Content

The PR body template (Step 10) contains only:
- The merge commit SHA (a public git ref, not a secret)
- Function names and file paths (public source identifiers)
- Confluence page IDs (non-secret page locators)
- The `doc-sync-meta` JSON block (page IDs + trigger SHA)

None of these fields can carry secrets by construction. `redactSecrets` is
applied to the final `JSON.stringify(result)` output as a belt-and-braces check.

Confluence XHTML written by `ConfluencePublisher` contains only the regenerated
function signature and JSDoc text — derived from TypeScript source that is already
public in the repository.

### Configuration Variables

Non-secret environment variables that govern pipeline behaviour. These are not
credentials and are not subject to `redactSecrets`, but they must be documented
here so that all required env vars are visible in a single location.

| Variable | Default | Description |
|---|---|---|
| `DOCS_DEFAULT_FILE` | `docs/api.md` | Fallback doc file path for scaffold target resolution; defaults to `docs/api.md` if unset. Used by `DocLocator.resolveScaffoldTarget` as step 3 of the three-step heuristic when neither `docs/<basename>.md` nor `docs/<dirname>.md` exists. |
| `CONFLUENCE_HEADING_LEVEL` | `h2` | Heading element level to scan when locating function sections in Confluence XHTML (e.g. `h2` or `h3`); configurable per A-2. |
| `CONFLUENCE_REQUEST_TIMEOUT_MS` | `30000` | Per-call timeout in milliseconds for all Confluence REST API requests. |
| `GITHUB_REQUEST_TIMEOUT_MS` | `30000` | Per-call timeout in milliseconds for all GitHub REST API requests via Octokit. |

### Allowlist for Confluence Publish (Workflow 2)

`ConfluencePublish` builds an allowlist of authorised page IDs from
`docs/confluence-map.json` and the `CONFLUENCE_PAGE_ID` env var. Page IDs
extracted from the PR body (an untrusted string) are cross-referenced against
this allowlist before any PUT is issued. IDs not on the allowlist are logged
with code `CONFLUENCE_PAGE_NOT_ALLOWLISTED` and skipped. This prevents a
crafted PR body from triggering writes to arbitrary Confluence pages.

### Workflow Permissions

Both workflows declare the minimum permission set:

- `doc-sync.yml`: `contents: write`, `pull-requests: write`
- `doc-sync-publish.yml`: `contents: read`, `pull-requests: read`

No `id-token: write` or `packages: write` permissions are granted.

---

## 10. Key Risks & Assumptions

| ID | Type | Statement |
|---|---|---|
| **A-1** | Assumption | The pipeline accesses Confluence via REST API v2 directly. FR-3's reference to "the configured Confluence MCP server" reflects the tooling used during requirements gathering; it does not impose an MCP runtime dependency. If an MCP bridge is required, only `ConfluencePublisher` needs to change. |
| **A-2** | Assumption | Confluence pages that document functions use heading level `<h2>` for function names, consistent with the `## functionName` convention in `docs/*.md`. The heading level is configurable via `CONFLUENCE_HEADING_LEVEL` (default `h2`) to accommodate `<h3>`-based pages. The pre-flight validation (Step 2) catches a mismatch before any mutations. |
| **A-3** | Assumption | The GitHub Actions runner has write access via `GITHUB_TOKEN` with `contents: write` and `pull-requests: write` declared in the workflow YAML. |
| **A-4** | Assumption | Confluence credentials are available as `CONFLUENCE_BASE_URL`, `CONFLUENCE_USERNAME`, and `CONFLUENCE_API_TOKEN` in GitHub Actions secrets. Either `CONFLUENCE_PAGE_ID` or `docs/confluence-map.json` maps source files to page IDs. |
| **A-5** | Assumption | At least one `docs/*.md` file exists, or `DOCS_DEFAULT_FILE` is set, so scaffold sections have a target. If no target can be resolved, the function is treated as `not-found` and listed under Known Limitations. |
| **A-7** | Assumption (W-1) | Confluence Cloud REST API v2 `PUT /wiki/api/v2/pages/{id}` with `status: "draft"` may either (a) create a separate unpublished draft revision that does not advance the published version counter, or (b) increment the published version counter. **Version-conflict risk:** if `status: "draft"` does NOT increment the published version counter (case a), the rollback undo must send version `N` (the original published version) with `status: "current"`, NOT `N+1`. Sending `N+1` when the published version counter did not advance results in HTTP 409 Conflict and a silently failed rollback that leaves the draft in place. **Preferred rollback:** if the Confluence Cloud API exposes a dedicated DELETE on the draft version, it must be used in preference to any version-based PUT, as it avoids version arithmetic entirely. **File-based fallback (Option B):** if the draft API is confirmed unavailable for the target licence, `ConfluencePublisher` stores proposed XHTML as `docs/_confluence-patches/<pageId>.html` in the PR branch; `ConfluencePublish` (Workflow 2) reads and applies those files. Sections 5 Steps 9 and 12 and Section 8 must be updated to reflect this fallback path once a path is chosen. **Empirical verification is required before T-11 merges** — the correct version number (N or N+1), or the DELETE endpoint availability, must be confirmed against the target Confluence Cloud instance and recorded here before any `ConfluencePublisher` implementation PR is merged. |
| **R-1** | Risk | Confluence storage format uses XHTML with `ac:` namespace elements that break standard XML parsers. Section boundary detection uses regex against the raw XHTML string. **Mitigation:** the pre-flight validation (Step 2) confirms that heading extraction works on the configured page before any mutations. If extraction fails for a specific function's section, that function is classified `not-found` and listed under Known Limitations — not a silent failure. |
| **R-2** | Risk | Two concurrent Actions runs for the same merge SHA can both pass the idempotency check and open duplicate PRs. **Mitigation:** the duplicate PR has identical content and can be closed manually; the probability is low (only a manual UI re-run scenario). |
| **R-3** | Risk | Confluence API rate limits could throttle a run that touches many pages. **Mitigation:** sequential processing with the `CONFLUENCE_REQUEST_TIMEOUT_MS` bound; HTTP 429 responses are surfaced as structured error log entries (`CONFLUENCE_RATE_LIMITED`). |
| **R-4** | Risk | The NFR-1 five-minute budget is enforced at the workflow level (`timeout-minutes: 5`) and at the per-call level (`CONFLUENCE_REQUEST_TIMEOUT_MS`, `GITHUB_REQUEST_TIMEOUT_MS`, both defaulting to 30 000 ms). In the worst case (10 distinct page IDs × 30 s per call × 2 calls each = 600 s), the API timeouts would exceed 5 minutes; the workflow-level guard is the decisive bound and will cancel the job. Each individual function still triggers at most two Confluence calls (GET + PUT) and the number of distinct page IDs is bounded by `docs/confluence-map.json`. |
| **R-5** | Risk | Branch protection rules that apply to `docs/*` branches will cause the push step to fail after the Confluence draft has already been written. **Mitigation:** `TriggerValidator` calls `GET /repos/{owner}/{repo}/branches/main/protection` before any mutation and logs a warning if restrictions are detected. The pipeline does not exit on this warning; it proceeds and lets the push step surface the error cleanly, after which rollback discards the draft. |

---

*End of Architecture document. Next phase: Design Review — do not begin
`docs/impl-plan.md` or any implementation until this document is human-approved.*
