# Design Review – Automated Documentation Sync Tool

Reviewed against [docs/architecture.md](./architecture.md).
Applying [review-checklist](../.github/skills/review-checklist/SKILLS.md): every
finding includes a Severity and a Decision. High-severity findings block
progression to Implementation.

---

## Findings

### F-01 · Notifier delivery channel undefined — ~~High~~ **Resolved**

**Risk:** The Notifier component is required for every failure path, yet its
delivery channel was undefined, leaving unattended runs with no operator signal.

**Decision:** Console/stderr formalized as the default delivery channel
(NFR-04 added to requirements.md). Production deployments must inject a durable
channel (Slack, PagerDuty, email) via `NotificationChannel`. Comment in
`src/notifier.ts` updated; architecture.md Notifier component entry updated.

---

### F-02 · LLM Fact Extractor error handling unspecified — ~~High~~ **Resolved**

**Risk:** An unhandled LLM API error could abort the run or silently produce
zero LLM facts, causing regressions on previously-verified facts.

**Decision:** Option A implemented — `LLMFactExtractor.extractDependencyFacts`
wraps the `llmClient.complete()` call in try/catch; on any API error it returns
an empty array. Fact Validator then classifies LLM-only facts as "Not Found",
making degradation visible to the reviewer without aborting the run.
`architecture.md` and `src/llmFactExtractor.ts` updated; test added.

---

### F-03 · Webhook signing secret not provisioned — ~~Medium~~ **Resolved**

**Risk:** The webhook trigger path is entirely non-functional without the HMAC
signing secret, with no explicit guidance for operators.

**Decision:** `src/webhookReceiver.ts` already fails closed (correct security
posture). Added operational guidance to `architecture.md` Resilience section:
use the cron scheduler as the primary trigger until the secret is provisioned;
assign provisioning to a named owner before enabling webhook triggering in
production. No code change required.

---

### F-04 · Single-instance assumption not guarded — ~~Medium~~ **Resolved**

**Risk:** Two concurrent process instances could corrupt the shared SQLite
Run State Store and Fact History Store.

**Decision:** Advisory file lock implemented in `src/index.ts` as exported
`acquireProcessLock` / `releaseProcessLock` functions. `main()` acquires the
lock before constructing clients and releases it unconditionally in `finally`.
Lock file path is `dbPath + '.lock'`. On `EEXIST`, the process exits with a
clear error message. Tests added; `architecture.md` Pipeline Orchestrator entry
updated.

---

### F-05 · Confluence template change detection missing — ~~Medium~~ **Resolved**

**Risk:** If the Confluence template's section structure changes between runs,
Section Merger could map facts to wrong or non-existent sections without any
human review.

**Decision:** `RunStateStore.getLastCompletedRun()` added. In `runPipeline`
(`src/index.ts`), after template ingestion the current section IDs are compared
against the last completed run's stored `templateSectionIds`. If they differ,
the run transitions to `pending_review` (not `failed`) and returns
`{ templateStructureChanged: true }`, pausing for human review. Current section
IDs are stored in run state data on every run for future comparison. Tests added;
`architecture.md` Template Ingestion Service entry updated.

---

### F-06 · HumanReviewGate PR creation lacks rate-limit retry — ~~Medium~~ **Resolved**

**Risk:** A 429 during PR creation would surface as an unhandled error after
the entire scan and extraction pipeline had already completed.

**Decision:** `HumanReviewGate.openReviewPr` now wraps `createPullRequest` in
the shared `withRetry` utility (`src/retry.ts`). A `classifyPrError` function
retries on `status === 429` and rethrows on all other errors. `retryOptions` is
injectable for testing. Tests added (retry succeeds, retries exhausted).
`architecture.md` Human Review Gate entry updated.

---

### F-07 · Token rotation requires process restart — ~~Low~~ **Resolved**

**Risk:** Operators may not know the restart + resume procedure after rotating a
token during an in-flight `pending_review` run.

**Decision:** Accepted trade-off confirmed; runbook note added to the Resilience
section of `architecture.md`: update the env var, restart the process —
`resumeIncompleteRuns` picks up any in-flight run automatically. No code change.

---

### F-08 · Regression resolution not mechanically enforced — ~~Low~~ **Resolved**

**Risk:** A reviewer could merge the review PR without making an explicit
decision on each regression, allowing stale values to propagate silently.

**Decision:** `formatDraft` in `src/humanReviewGate.ts` now appends a
`### Reviewer Checklist (Regressions)` section with one `- [ ]` checkbox per
regression when regressions are present. This makes skipping a regression
visually conspicuous in the GitHub PR UI. Tests added (checklist present when
regressions exist, absent when they don't).

---

## Decisions Summary

| # | Finding | Severity | Resolution |
|---|---|---|---|
| F-01 | Notifier delivery channel undefined | ~~High~~ | NFR-04 added; console/stderr is default; production must inject durable channel |
| F-02 | LLM error handling unspecified | ~~High~~ | Option A: degrade to empty on API error; Not Found surfaces degradation |
| F-03 | Webhook signing secret not provisioned | ~~Medium~~ | Operational note added; cron is interim trigger; provisioning needs owner |
| F-04 | Single-instance not guarded | ~~Medium~~ | Advisory file lock in `main()`; EEXIST → informative error |
| F-05 | Template change detection missing | ~~Medium~~ | Section-ID diff vs last completed run; pause at `pending_review` on change |
| F-06 | HumanReviewGate no rate-limit retry | ~~Medium~~ | `withRetry` applied; 429 retried; other errors rethrown |
| F-07 | Token rotation requires restart | ~~Low~~ | Runbook note added to architecture.md |
| F-08 | Regression resolution not enforced | ~~Low~~ | `- [ ]` checklist per regression in PR body |

## Overall Result

**Pass — all 8 findings resolved.** Architecture may advance to Planning /
Implementation.
