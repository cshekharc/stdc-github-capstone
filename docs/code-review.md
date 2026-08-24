# Code Review — Automated Documentation Sync

**Reviewer:** code-reviewer subagent
**Date:** 2026-08-24
**Phase:** 6 — Code Review
**Test Baseline:** 365 tests across 23 files — all pass (`npm test`, 1.88 s)
**Lint Baseline:** `npm run lint` — 0 warnings, 0 errors

---

## Review Scope

**Source files reviewed (all under `src/`):**

- `src/types.ts`
- `src/utils/redact-secrets.ts`
- `src/utils/confluence-auth.ts`
- `src/rollback-manager.ts`
- `src/drift-comparator.ts`
- `src/regenerator/index.ts`
- `src/drift-detector/index.ts`
- `src/doc-locator/index.ts`
- `src/git-publisher/index.ts`
- `src/pipeline.ts`
- `src/index.ts`
- `src/confluence-publisher/index.ts`
- `src/confluence-publish.ts`
- `src/trigger-validator.ts`

**Reference documents:** `docs/requirements.md` and `docs/architecture.md`

---

## Summary

The core pipeline is well-structured and largely correct. Security boundaries are sound: `redactSecrets` is applied at every emission boundary, credentials are never logged, and the Confluence publish allowlist guards against crafted PR bodies. All 365 tests pass and lint is clean.

Three substantive gaps exist between the implementation and the requirements:

1. FR-12 compliance is missing — `compareDrift` does not compute `discrepancyType`, `StalenessEntry`/`StalenessReport` types are absent from `src/types.ts`, and the pipeline does not construct an explicit `StalenessReport` before invoking the regenerator.
2. The pipeline commits and opens a PR even when no documentation changed (`affectedFunctionNames` is empty), violating the implicit precondition of FR-7.
3. Dev-dependency vulnerabilities in the vitest chain include one critical CVE.

These issues block merge but do not require a full rewrite.

---

## Findings

### Finding 1 — FR-12 / AC-10: `discrepancyType` not computed (MAJOR)

**File:** `src/drift-comparator.ts` (entire module); `src/types.ts` (module-level); `src/pipeline.ts` (lines 153–200, 205–251)

**Problem:** FR-12 and AC-10 require every staleness judgment to carry a `discrepancyType` of `'signature-drift'`, `'doc-comment-drift'`, or `'both'`. The `compareDrift` function returns only `ComparisonResult` (`'stale' | 'current' | 'not-found'`) and never computes which aspect drifted. The `StalenessEntry` and `StalenessReport` types are documented in architecture §6 as cross-module types but are absent from `src/types.ts` (the types test at `test/unit/types.test.ts` confirms only five types are exported, not seven). The pipeline never constructs an explicit `StalenessReport`; it interleaves comparison and regeneration in a single `for` loop, directly violating the FR-12 isolation constraint: "the regeneration step shall not re-read documentation files or re-parse source files to determine which sections require regeneration."

**Recommendation:** (a) Add `discrepancyType` computation to `compareDrift` by performing separate signature and JSDoc comparisons. (b) Add `StalenessEntry` and `StalenessReport` to `src/types.ts`. (c) Refactor `pipeline.ts` to build a `StalenessReport` array after all `compareDrift` calls and pass it to the regenerator, rather than calling the regenerator inline per function.

**Severity:** Major — AC-10 acceptance criterion is unmet; FR-12 isolation boundary is broken.
**Status:** Not fixed.

---

### Finding 2 — Empty-commit/PR on no-drift runs (MAJOR)

**File:** `src/pipeline.ts`, lines 256–262

**Problem:** `commitAndPush` and `createPR` are called unconditionally after the processing loop, regardless of whether `affectedFunctionNames` is empty. When no exported function has drifted documentation, the pipeline still creates a sync branch, makes an empty git commit, pushes it, and opens a PR. FR-7 states the PR shall list "every function whose section was regenerated or scaffolded" — a PR with empty lists is misleading and wasteful. FR-10's idempotency check only prevents duplicate PRs for the same SHA; it does not guard against PRs for no-op runs.

**Recommendation:** Add a guard before `commitAndPush`: if `affectedFunctionNames.length === 0`, log a structured `{ info: 'NO_DRIFT_DETECTED' }` and return without committing.

**Severity:** Major — creates spurious commits and PRs on every trigger even when documentation is current.
**Status:** Not fixed.

---

### Finding 3 — Critical CVE in vitest dev-dependency chain (HIGH)

**File:** `package.json` (devDependencies); `package-lock.json` (dependency chain)

**Problem:** `npm audit` reports 5 vulnerabilities in the `esbuild <= 0.24.2` -> `vite <= 6.4.2` -> `vitest <= 3.2.5` chain. The advisory is GHSA-67mh-4wv8-2f99 (esbuild development server allows any website to issue cross-origin requests to it and read responses). The highest reported severity is **critical**. Although these are devDependencies not shipped to production, they execute on CI runners that may also have repository access tokens in the environment.

**Recommendation:** Upgrade to `vitest@4.x` (the fix identified by `npm audit fix --force`). Pin `esbuild >= 0.25.0`.

**Severity:** High (dev-only but runner credential exposure risk).
**Status:** Not fixed.

---

### Finding 4 — `StalenessEntry` and `StalenessReport` absent from `src/types.ts` (MODERATE)

**File:** `src/types.ts`; `test/unit/types.test.ts`

**Problem:** Architecture §6 states these two types cross at least two module boundaries. They are absent from `src/types.ts` and untested. Blocks FR-12 fix (Finding 1).

**Recommendation:** Add `StalenessEntry` and `StalenessReport` with their architecture-specified shapes; add structural tests in `test/unit/types.test.ts`.

**Severity:** Moderate — structural incompleteness with the architecture.
**Status:** Not fixed.

---

### Finding 5 — Confluence PUT missing `body` field (MODERATE — deferred)

**File:** `src/confluence-publish.ts`, lines 281–293

**Problem:** The `PUT` request that transitions a Confluence page from `status: "draft"` to `status: "current"` sends only `{ status, title, version }` — no `body` field. If Confluence Cloud interprets a `PUT` without a `body` field as "clear the page body," the published page will be empty. `revertToPublished` in `src/confluence-publisher/index.ts` does include the body on its `PUT`, creating an asymmetry.

**Recommendation:** Include the current draft body in the Workflow 2 `PUT` payload.

**Severity:** Moderate — potential data loss; currently deferred by T-09/T-11 Known Limitations.
**Status:** Deferred (blocked by T-09/T-11).

---

### Finding 6 — Non-null assertions in `locateMarkdownSection` (MINOR)

**File:** `src/doc-locator/index.ts`, lines 93–101

**Problem:** `heading.position!.start.offset!` uses two non-null assertions. If remark parses a file without position data, these throw `TypeError` rather than returning a structured error.

**Recommendation:** Replace non-null assertions with explicit undefined checks; log a structured warning and skip the file on failure.

**Severity:** Minor — defensive gap; remark reliably provides positions in current usage.
**Status:** Not fixed.

---

### Finding 7 — DRY violation: `affectedFunctionNames` deduplication repeated 4 times (MINOR)

**File:** `src/pipeline.ts`, lines 169–170, 189–190, 225–226, 239–240

**Problem:** The pattern `if (!affectedFunctionNames.includes(fn.name)) { affectedFunctionNames.push(fn.name); }` is repeated four times.

**Recommendation:** Extract to `function addAffected(names: string[], name: string): void`.

**Severity:** Minor — code clarity.
**Status:** Not fixed.

---

### Finding 8 — `confluence-map.json` parsed independently in two modules (MINOR)

**File:** `src/doc-locator/index.ts`, lines 278–284; `src/confluence-publish.ts`, lines 178–197

**Problem:** `docs/confluence-map.json` is read and JSON-parsed independently in two places with separate try/catch blocks.

**Recommendation:** Create `src/utils/confluence-map.ts` exporting `loadConfluenceMap()` and call it from both consumers.

**Severity:** Minor — DRY violation.
**Status:** Not fixed.

---

### Finding 9 — Inconsistent `FR-` vs `F-` prefix in JSDoc cross-references (MINOR)

**File:** `src/rollback-manager.ts`, `src/drift-detector/index.ts`, `src/git-publisher/index.ts`, `src/types.ts`

**Problem:** Some JSDoc comments use `F-3`, `F-6`, `F-9` while the requirements document uses `FR-` throughout.

**Recommendation:** Standardise all cross-references to the `FR-` prefix.

**Severity:** Minor — traceability.
**Status:** Not fixed.

---

### Finding 10 — Unguarded `readFileSync` in `trigger-validator.ts` (MINOR)

**File:** `src/trigger-validator.ts`, lines 111–112

**Problem:** `readFileSync(eventPath, 'utf-8')` is called without a try-catch. If `GITHUB_EVENT_PATH` is unset or points to a non-existent file, the raw Node `ENOENT` error propagates rather than a structured `{ error: "EVENT_FILE_READ_FAILED", eventPath }`.

**Recommendation:** Wrap in try-catch; emit structured error and call `process.exit(1)` on failure.

**Severity:** Minor — operational quality; NFR-3 structured error logging partially satisfied.
**Status:** Not fixed.

---

## Known Limitations (Unimplemented Tasks)

These tasks were recorded as not-implemented at the close of Phase 5 (human fast-track decision, 2026-08-24). They must be listed in the PR description under "Known Limitations."

| Task | Status | Reason |
|------|--------|--------|
| T-09: ConfluencePublisher live integration | Blocked | Requires real Confluence Cloud credentials; HTTP 403 licence restriction during development. |
| T-10: DocLocator — Confluence path (live fetch) | Blocked | Depends on T-09 (live Confluence access unavailable). |
| T-11: Confluence draft API version semantics | Blocked | W-1 assumption (architecture §10 A-7): Confluence Cloud draft API behaviour unverified; `status: "draft"` version increment semantics not confirmed against a live instance. |
| T-13: Not started | Fast-tracked | Pending scope decision post-review. |
| T-14: Not started | Fast-tracked | Pending scope decision post-review. |
| T-15: Not started | Fast-tracked | `src/index.ts` is a placeholder; full orchestration entry-point wiring not complete. |
| T-16: Not started | Fast-tracked | Pending scope decision post-review. |
| T-17: Not started | Fast-tracked | Pending scope decision post-review. |
| T-18: Confluence publish flow (Workflow 2 live) | Blocked | Depends on T-09 (live Confluence access unavailable). |

---

## Test Results

| Test File | Tests | Result |
|-----------|------:|--------|
| `test/unit/redact-secrets.test.ts` | 30 | Pass |
| `test/unit/rollback-manager.test.ts` | 10 | Pass |
| `test/unit/pipeline.test.ts` | 29 | Pass |
| `test/unit/trigger-validator.test.ts` | 27 | Pass |
| `test/unit/git-publisher.test.ts` | 45 | Pass |
| `test/unit/confluence-publisher.test.ts` | 26 | Pass |
| `test/unit/confluence-publish.test.ts` | 27 | Pass |
| `test/unit/regenerator.test.ts` | 32 | Pass |
| `test/unit/doc-locator-confluence.test.ts` | 28 | Pass |
| `test/unit/doc-locator-markdown.test.ts` | 21 | Pass |
| `test/unit/drift-comparator.test.ts` | 12 | Pass |
| `test/unit/drift-detector.test.ts` | 18 | Pass |
| `test/unit/types.test.ts` | 10 | Pass |
| `test/e2e/happy-path-confluence.spec.ts` | 6 | Pass |
| `test/e2e/happy-path-markdown.spec.ts` | 6 | Pass |
| `test/e2e/not-found.spec.ts` | 5 | Pass |
| `test/e2e/rollback-confluence.spec.ts` | 4 | Pass |
| `test/e2e/rollback-github.spec.ts` | 5 | Pass |
| `test/e2e/scaffold-new-function.spec.ts` | 6 | Pass |
| `test/e2e/idempotency.spec.ts` | 4 | Pass |
| `test/e2e/confluence-publish.spec.ts` | 5 | Pass |
| `test/e2e/preflight-fail.spec.ts` | 5 | Pass |
| `test/e2e/overloads.spec.ts` | 4 | Pass |
| **Total** | **365** | **All pass** |

Note: `drift-comparator.test.ts` (12 tests) verifies `'stale' | 'current' | 'not-found'` outcomes but has no test for `discrepancyType` because the function does not compute it. AC-10 is therefore not validated by the current test suite.

Note: `types.test.ts` (10 tests) exercises 5 of the 7 cross-module types. `StalenessEntry` and `StalenessReport` are absent from both `src/types.ts` and the test file.

---

## Checklist Verdict

| Area | Verdict | Notes |
|------|---------|-------|
| Correctness | Fail | FR-12 not implemented (Finding 1); empty-commit/PR on no-drift runs (Finding 2); `StalenessEntry`/`StalenessReport` absent from `types.ts` (Finding 4). |
| Security | Pass | `redactSecrets` applied at all emission boundaries; credentials never logged; Confluence allowlist enforced in Workflow 2. |
| Error Handling | Concern | Non-null assertions in `locateMarkdownSection` (Finding 6); unguarded `readFileSync` in `validateTrigger` (Finding 10). |
| Test Coverage | Fail | AC-10 (`discrepancyType`) untested; `StalenessEntry`/`StalenessReport` untested; empty-drift scenario untested. |
| Code Clarity | Pass | JSDoc present on all exported functions (NFR-4 satisfied); minor `FR-` vs `F-` prefix inconsistency. |
| DRY | Concern | `affectedFunctionNames` deduplication 4x in `pipeline.ts` (Finding 7); `confluence-map.json` parsed independently in 2 modules (Finding 8). |
| Dependency Safety | Fail | Critical/high CVE in `esbuild`/`vite`/`vitest` dev-dependency chain (GHSA-67mh-4wv8-2f99) (Finding 3). |

---

## Verdict

**APPROVED WITH CONDITIONS**

This review is submitted in the context of a human fast-track decision. The pipeline cannot be merged as-is due to three blocking issues, but the PR may be opened with the conditions and known limitations clearly stated:

**Must-fix before merge:**
1. Finding 1 — FR-12 compliance: add `StalenessEntry`/`StalenessReport` types, implement `discrepancyType` in `compareDrift`, refactor `pipeline.ts` to build explicit `StalenessReport` before calling regenerator.
2. Finding 2 — Empty-commit guard: add no-drift early-exit in `pipeline.ts` before `commitAndPush`.
3. Finding 3 — Upgrade `vitest` to `^4.x` to resolve critical CVE chain (GHSA-67mh-4wv8-2f99).

**Deferred to follow-up issues (not blocking PR):**
- Finding 4: `StalenessEntry`/`StalenessReport` (partially overlaps Finding 1)
- Finding 5: Confluence PUT body (blocked by T-09/T-11)
- Findings 6–10: Minor defensive and DRY improvements
- T-09, T-10, T-11, T-13–T-18: Known Limitations recorded per fast-track decision

Ready to proceed to **Phase 7 — Verification** (`docs/verification-report.md`) once human approval is received.
