# Design Review: Automated Documentation Sync Pipeline

**Phase:** 3 — Design Review
**Date:** 2026-08-24
**Reviewer:** Staff Engineer (skeptical review, independent of authorship)
**Artifact under review:** `docs/architecture.md` (revised post-F-1 through F-12)
**Supporting artifact:** `docs/requirements.md` (Phase 1, approved)
**Implementation examined:** `src/` (all modules), `.github/workflows/`

---

## Summary Verdict

**Approved with changes**

Three High-severity findings must be resolved before implementation can proceed to
a merged state. All previous Critical and Major findings (F-1 through F-12 from the
prior review cycle) were correctly addressed in the revised architecture. No new
Critical-severity issues were found. The three High findings are architectural
omissions — none requires a redesign — but they each have confirmed implementation
consequences: two are reproducible defects in already-written code, and one exposes
an unvalidated assumption that makes a rollback path incorrect in all cases.

**Implementation may not merge until the three required changes are applied to both
`docs/architecture.md` and the corresponding source modules.**

---

## Requirement Coverage Matrix

| ID | Requirement Summary | Satisfying Component(s) | Gap? |
|---|---|---|---|
| FR-1 | Trigger on PR merge to main | `doc-sync.yml` — `pull_request: closed` + `merged == true` guard | None |
| FR-2(a) | Detect modified exported functions | `DriftDetector` (ts-morph, `git show SHA^1:file`) | None |
| FR-2(b) | Detect newly added exported functions | `DriftDetector` (`changeType: 'added'` classification) | None |
| FR-3 | Locate doc section by exact heading match | `DocLocator` — remark AST offsets (Markdown); direct page-ID fetch + XHTML regex (Confluence) | None |
| FR-4 | Compare only bounded section; mark stale on signature or JSDoc drift | `DriftComparator` — uses `DocSection` offsets; `discrepancyType` enum | None |
| FR-5 | Regenerate stale sections without altering other content | `SectionRegenerator` — string-splice only; `remark-stringify` explicitly excluded | None |
| FR-6 | Create `docs/sync-<timestamp>` branch; `docs:` commit; no auto-reviewer | `GitPublisher.createSyncBranch` + `commitAndPush` + `createPR` | None |
| FR-7 | Single consolidated PR listing all affected functions | `GitPublisher.createPR` — PR body template with regenerated/scaffolded/notFound lists | None |
| FR-8 | No new section for modified function with no heading; record as Known Limitations | `DocLocator` `not-found` sentinel → `PipelineResult.notFound` → PR body | None |
| FR-9 | No modification of unrelated sections | Structural: only `changedFiles` functions enter the pipeline; offset-bounded splice | None |
| FR-10 | Exactly one PR per merge SHA; idempotency | `TriggerValidator` — paginates `docs/sync-*` PRs, checks `Triggered-by:` body sentinel | None |
| FR-11 | Scaffold skeleton for newly added functions | `SectionRegenerator.buildScaffoldSection` + `DocLocator.resolveScaffoldTarget` | **GAP: scaffold target algorithm absent from architecture** (see R-01) |
| FR-12 | Staleness summary as sole regeneration input | `StalenessReport` type; FR-12 handoff point explicitly enforced in architecture | None |
| NFR-1 | Pipeline completes within 5 minutes | `timeout-minutes: 5` (Workflow 1); per-call timeouts via `CONFLUENCE_REQUEST_TIMEOUT_MS` / `GITHUB_REQUEST_TIMEOUT_MS` | None |
| NFR-2 | No secrets written to docs, Confluence, commits, or PR fields | `redactSecrets` (6-pattern inventory); env var isolation; `Authorization` header never logged | None |
| NFR-3 | Rollback on failure; no partial branch/file/Confluence edit | `RollbackManager` LIFO stack; register-then-mutate invariant | **GAP: post-commit git rollback is broken** (see R-02, R-03) |
| NFR-4 | All exported `src/` functions carry JSDoc | `eslint-plugin-jsdoc` `require-jsdoc` rule in CI lint | None |
| NFR-5 | Unit tests (Vitest) and e2e tests (Playwright) | Module seams enforced by component boundaries; Vitest + Playwright in tech stack | None |
| NFR-6 | Every doc-sync PR cites triggering SHA | `GitPublisher.createPR` — `Triggered-by: <sha>` line in PR body | None |
| NFR-7 | Confluence changes require human review before publishing | Two-workflow model: Workflow 1 writes `status: "draft"`; Workflow 2 publishes only on PR merge | None |

---

## Risk Table

Risks are ranked High → Medium → Low within each tier.

| ID | Severity | Description | Affected Requirements | Mitigation Assessment |
|---|---|---|---|---|
| R-01 | **High** | The scaffold target selection algorithm for FR-11 (`resolveScaffoldTarget`) is absent from the architecture. The implementation uses a 3-step heuristic: (1) `docs/<basename>.md`, (2) `docs/<dirname>.md`, (3) `DOCS_DEFAULT_FILE` env var or `docs/api.md`. None of these steps appear anywhere in `docs/architecture.md`. An implementor following only the architecture document could not reproduce this behaviour, and no unit test can verify "correct" scaffold placement without the algorithm being specified. | FR-11, AC-9, NFR-5 | **Missing** — algorithm exists only in source code |
| R-02 | **High** | After `GitPublisher.commitAndPush()` executes, HEAD on the sync branch points to the new commit. The file-write undo registered by `writeDocFile` (`git checkout HEAD -- <file>`) restores the file to HEAD, which IS the committed new content. The undo is therefore a no-op for any failure occurring after the commit step (e.g., push failure, PR creation failure). The architecture's register-then-mutate invariant is stated correctly but does not acknowledge this HEAD-drift problem. Confirmed defect in `src/git-publisher/index.ts` line 144-148. | NFR-3, AC-8 | **Missing** — architecture does not describe this failure mode or a mitigation |
| R-03 | **High** | `GitPublisher.createSyncBranch` registers `git branch -D <branchName>` as the branch-creation undo. After `git checkout -b docs/sync-<ts>` the process is ON the sync branch. `git branch -D` on the currently-checked-out branch always fails with "Cannot delete the branch you are currently on." `RollbackManager` catches the failure, logs it, and continues — but the local sync branch is never deleted. Combined with R-02, any failure after the commit step leaves the working directory with new file content and an undeleted local branch. Confirmed defect in `src/git-publisher/index.ts` lines 109-115. | NFR-3, AC-8 | **Missing** — architecture does not include a `git checkout main` step in the rollback sequence |
| R-04 | **High** | Assumption A-7 explicitly states that Confluence Cloud REST API v2 `PUT` with `status: "draft"` behaviour was never verified against the target instance ("403 licence restriction"). The `ConfluencePublisher` rollback undo sends the pre-draft version number with `status: "current"`. If the Confluence API rejects this with HTTP 409 (version conflict — a documented behaviour when the submitted version is not exactly `currentVersion + 1`), the rollback silently fails and the draft remains. The fallback (storing patches as files in the PR branch) is mentioned in A-7 but not designed. | NFR-3, AC-8, FR-5 | **Partial** — fallback acknowledged but not specified; rollback version logic is unproven |
| R-05 | **Medium** | `docs/confluence-map.json` is referenced in six locations across the architecture (DocLocator, ConfluencePublish, Step 5, Step 12, A-4, A-5) but its schema is never defined. The implementation treats it as `Record<string, string>` where keys are repo-relative `sourceFilePath` strings and values are page-ID strings. The `_comment` key is filtered out in `confluence-publish.ts` but not mentioned in the architecture. Without a schema definition, adding new page mappings requires reading source code rather than the architecture. | FR-3, FR-11 | **Missing** — schema inference requires reading implementation |
| R-06 | **Medium** | HTTP 429 rate-limit responses from the Confluence API cause the pipeline to fail with a structured log entry (`CONFLUENCE_RATE_LIMITED`) and no retry. For repositories with multiple changed functions mapping to separate Confluence pages, a brief Atlassian rate-limit window will permanently fail the run and require a manual re-trigger. The architecture acknowledges R-3 but provides no backoff strategy. | NFR-1, NFR-3 | **Partial** — error is surfaced but no recovery path exists |
| R-07 | **Medium** | When `affectedFunctionNames` is empty after all per-function processing (e.g., all located sections are `'current'`, or all modified functions are `'not-found'`), `pipeline.ts` still calls `commitAndPush` and `createPR`, producing a vacuous branch, empty commit, and PR whose regenerated/scaffolded lists both read `_none_`. The architecture does not specify an early-exit condition for this case, and no condition exists in the implementation. This wastes CI time and creates noise PRs. | FR-7, FR-10 | **Missing** — not described; confirmed in `pipeline.ts` lines 256-262 |
| R-08 | **Low** | `DocSection.sectionEndOffset` is described as the byte offset of "the next same-or-higher heading." This conflicts with FR-3's phrasing "heading of equal or lesser depth." In standard Markdown vocabulary: `##` is depth 2; `#` is depth 1 (lesser depth, higher in hierarchy). "Same-or-higher heading" could be read as same-or-deeper (h2 → h3), inverting the boundary. The implementation is correct (`depth <= 2`), but the architecture's terminology creates an implementation trap. | FR-3, FR-4, AC-2 | **Partial** — implementation correct; architecture phrasing is a documentation defect |
| R-09 | **Low** | `redactSecrets` pattern 6 (`[A-Za-z0-9+/]{40,}={0,2}`) matches 40-character git commit SHAs (which are 40-character hex strings, a subset of the pattern). `PipelineResult.triggerCommitSha` emitted to stdout would be redacted as `[REDACTED]`, degrading NFR-6 traceability in the structured output log. The architecture acknowledges false positives as "accepted" but does not note this specific impact on the NFR-6 field. | NFR-2, NFR-6 | **Partial** — acknowledged tradeoff; traceability impact on stdout output is uncalled-out |
| R-10 | **Low** | `StalenessReport` includes entries with `status: 'current'` (functions whose documentation is up to date). `SectionRegenerator` must iterate and skip these. FR-12's isolation boundary requires the regenerator to "not re-read source files or re-parse source files" — it does not require `current` entries to be included. Including them adds noise and creates a subtle invariant: callers of `SectionRegenerator` must not assume every entry in the report requires action. | FR-12 | **Adequate** — minor design inefficiency; not a correctness defect |

---

## Required Changes

The following changes must be made to `docs/architecture.md` **and to the corresponding
source modules** before any implementation PR is merged.

**1. [R-01 — High] Define the scaffold target selection algorithm in the architecture.**

Add the following to the `DocLocator` component description (Section 4, component table)
and to Step 8 of the Data Flow (Section 5):

> `resolveScaffoldTarget(sourceFilePath)` uses a three-step heuristic:
> 1. If `docs/<basename>.md` exists (where `<basename>` is the TypeScript file name
>    without the `.ts` extension), return that path.
> 2. Else if `docs/<dirname>.md` exists (where `<dirname>` is the immediate parent
>    directory name of the source file), return that path.
> 3. Else return the value of `DOCS_DEFAULT_FILE` env var, or `docs/api.md` if unset.
> A function for which all three steps fail (i.e., `DOCS_DEFAULT_FILE` resolves to a
> non-existent path) is treated as `not-found` for scaffolding and listed under
> Known Limitations.

Also add `DOCS_DEFAULT_FILE` to the env var table in Section 9 (it is missing from
the security section's credential inventory, though it is present in the workflow YAML).

**2. [R-02 / R-03 — High] Fix the git rollback architecture for post-commit failures.**

The current architecture's register-then-mutate invariant is correct for pre-commit
failures but does not address failures after `commitAndPush`. Two concrete defects
must be corrected:

**(a)** Replace the file-write undo strategy in `GitPublisher.writeDocFile`. Instead of
`git checkout HEAD -- <file>` (which becomes a no-op after the commit), the undo
closure must capture the original file content **at registration time** and write it back
directly via `fs.writeFile`. The architecture's Section 8 rollback table (mutation
`writeFile(docs/foo.md, newContent)`) must be updated from:

> Undo: `git checkout HEAD -- docs/foo.md`

to:

> Undo: `fs.writeFile(docs/foo.md, capturedOriginalContent)` — original content
> captured at registration time, immune to HEAD state changes.

For newly-created files (no prior content), the undo remains `fs.unlink` as currently
specified.

**(b)** The branch-creation undo (`git branch -D docs/sync-<ts>`) must be preceded by
a `git checkout main` step. Update Section 8's rollback table and Section 5 Step 7 to
state:

> Branch-create undo (LIFO last): `git checkout main && git branch -D docs/sync-<ts>`

Both fixes must be applied in `src/git-publisher/index.ts` as part of the same change.

**3. [R-04 — High] Resolve or design A-7 before merging any ConfluencePublisher
implementation PR.**

The architecture (A-7) flags the Confluence draft API as unverified and mentions a
fallback but does not specify it. Before implementation merges, one of the following
must be added to A-7 and Section 8:

*(Option A — preferred)* Verify against the target Confluence Cloud instance whether
`PUT status: "draft"` creates a separate unpublished revision (version counter does not
advance on the published page) or increments the published version. Document the
verified behaviour in A-7. Update the rollback undo in the Section 8 table to use the
correct version number (either the original `N` for a separate draft, or `N+1` for a
draft-as-next-version) or a dedicated "discard draft" API call (`DELETE` on the draft
version) if one is available.

*(Option B — fallback)* If the draft API is confirmed unavailable for the target licence,
fully design the file-based fallback: `ConfluencePublisher` stores proposed XHTML as
`docs/_confluence-patches/<pageId>.html` in the PR branch; `ConfluencePublish` (Workflow
2) reads and applies those files. Update Section 5 Steps 9 and 12, Section 8, and the
Mermaid diagram to reflect the fallback path. Remove the "assumed rather than empirically
confirmed" language from A-7 once a path is chosen.

---

## Recommended Changes

The following items are non-blocking improvements to be addressed before or during
implementation but do not prevent architecture approval.

1. **[R-05] Define the `docs/confluence-map.json` schema.** Add a subsection (or
   annotated example) in Section 5 or Section 7 stating: keys are repo-relative
   `sourceFilePath` strings (e.g., `"src/utils.ts"`); values are Confluence page ID
   strings (numeric IDs as strings, e.g., `"32833537"`); the `_comment` key is
   ignored. Note that directory-level mappings (e.g., `"src/utils/"`) are NOT
   supported — only exact file-path keys match.

2. **[R-06] Add a retry/backoff policy for HTTP 429.** R-3 in Section 10 acknowledges
   rate limit risk but provides no recovery. Add the following to R-3:
   > Mitigation (enhanced): on HTTP 429, `ConfluencePublisher` retries up to
   > `CONFLUENCE_RETRY_LIMIT` times (default 3) with exponential backoff starting at
   > `CONFLUENCE_RETRY_BASE_MS` ms (default 1 000 ms). After the final retry, the
   > structured error `CONFLUENCE_RATE_LIMITED` is emitted and the pipeline exits
   > non-zero. This bounds worst-case added latency at approximately
   > `3 × (1 + 2 + 4) = 21 s` per call while making transient rate limits survivable.

3. **[R-07] Add an early-exit guard when no sections are affected.** The pipeline
   currently creates a branch and opens a PR even when `affectedFunctionNames` is empty.
   Add to Step 10 in Section 5:
   > If `affectedFunctionNames.length === 0` and `result.notFound.length === 0` after
   > all per-function processing, the pipeline exits 0 with
   > `{ skipped: true, reason: "NO_DRIFT_DETECTED" }` without creating a branch,
   > committing, or opening a PR. `RollbackManager.rollback()` is called to clean up
   > the sync branch that was created in Step 7.

4. **[R-08] Correct heading-depth terminology.** In `DocSection.sectionEndOffset`'s
   JSDoc comment and in Section 5 Step 5, replace "next same-or-higher heading" with:
   > "the first subsequent heading whose depth (ATX `#` count) is ≤ the target heading's
   > depth (i.e., a heading at equal or lower nesting level, e.g., `#` or `##` for a
   > target `##` heading)"
   This matches FR-3's "equal or lesser depth" exactly and eliminates the ambiguity.

5. **[R-09] Narrow redactSecrets pattern 6 or exclude hex-only strings.** The current
   pattern `[A-Za-z0-9+/]{40,}={0,2}` matches 40-character git commit SHAs, redacting
   `PipelineResult.triggerCommitSha` from stdout. Consider excluding strings that
   contain only hex characters (`[0-9a-fA-F]{40,}`) by applying a negative lookahead:
   `(?![0-9a-fA-F]+(?:={0,2})?$)[A-Za-z0-9+/]{40,}={0,2}`. Alternatively, emit
   `triggerCommitSha` before applying `redactSecrets` (as a known-public value). Update
   the pattern table in Section 9 with the chosen approach.

6. **Add a direct Confluence draft link to the PR body.** NFR-7 requires Confluence
   changes to be "visible to the reviewer as a diff." The PR body currently embeds only
   page IDs inside the machine-readable `doc-sync-meta` block. Add a human-readable
   `### Confluence Drafts` section to the PR body template in `GitPublisher.createPR`
   containing hyperlinks in the form:
   `<CONFLUENCE_BASE_URL>/pages/viewpreviousversions.action?pageId=<id>` (or the
   equivalent draft-preview URL for the target instance). This makes the diff navigable
   from the PR without requiring the reviewer to know the Confluence URL structure.

---

## Reviewer Notes

The following assumptions require validation before or during the implementation phase.
These are not blocking for architecture approval but must be confirmed before the
relevant source modules are merged.

**RN-1 (A-7 — Critical path before ConfluencePublisher merge)**
The Confluence Cloud REST API v2 `PUT /wiki/api/v2/pages/{id}` with `status: "draft"`
has not been tested against the target Atlassian Cloud instance. Before merging
`src/confluence-publisher/index.ts`, confirm empirically whether a draft PUT:
(a) creates a separate unpublished version without incrementing the published version
number, or (b) increments the published version number. The rollback undo logic is
incorrect for case (b) as currently specified.

**RN-2 (R-4 — Confluence XHTML regex against real fixture)**
The `extractConfluenceSection` regex handles `<h2>name</h2>` and
`<h2><span ...>name</span></h2>`. A real Confluence page fixture must be captured
into `test/fixtures/confluence/` and the unit test must confirm the regex matches
before the implementation phase closes. Atlassian's storage format includes additional
heading wrappers (e.g., `<h2 id="anchor-name">text</h2>`) that the current regex
handles via `[^>]*` on the next-heading scan but NOT on the target-heading match (the
target pattern anchors on `<h2>` with no attributes). Confirm the regex handles the
`id` attribute case.

**RN-3 (CONFLUENCE_USERNAME in TriggerValidator context)**
`TriggerValidator` instantiates `ConfluencePublisher` to run the pre-flight validation
(Step 2). `ConfluencePublisher` uses `buildConfluenceAuthHeader` which reads
`CONFLUENCE_USERNAME`. The TriggerValidator component description in Section 4 lists
its inputs as `GITHUB_EVENT_PATH`, `GITHUB_SHA`, `GITHUB_REPOSITORY`, `GITHUB_TOKEN`,
`CONFLUENCE_PAGE_ID` — but not `CONFLUENCE_USERNAME`. This implicit dependency should
be added to the TriggerValidator input list so downstream teams configuring secrets
know all required env vars.

**RN-4 (Workflow 2 timeout)**
Workflow 2 (`doc-sync-publish.yml`) uses `timeout-minutes: 10`. NFR-1 specifies "5
minutes" for "the full pipeline (drift detection through PR creation)." NFR-1 does not
apply to Workflow 2 (Confluence publication post-merge) — confirm this interpretation
is acceptable to the product owner, and add a note to NFR-1 or Section 5 Step 12
clarifying that the 5-minute SLA covers Workflow 1 only.

**RN-5 (GitHub commit files pagination)**
`TriggerValidator` Step 3 calls `GET /repos/{owner}/{repo}/commits/{sha}` to retrieve
changed files. This endpoint returns at most 3 000 changed files and paginates the
`files` array with 300 files per page. For large PRs (uncommon but not impossible),
files beyond page 1 may be silently missed. The architecture does not mention this
limit. If the project targets repositories where PRs routinely touch more than 300 TypeScript
files, pagination over the commit files endpoint must be implemented.

---

*End of Design Review — `docs/architecture.md` is Approved with changes. Required
changes RC-1 through RC-3 must be addressed in `docs/architecture.md` and in the
corresponding source modules before any implementation PR is merged. Recommended
changes RC-4 through RC-6 and RN-1 through RN-5 are deferred to implementation
with the conditions above.*
