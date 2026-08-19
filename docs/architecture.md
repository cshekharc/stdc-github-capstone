# Architecture – Automated Documentation Sync Tool

Based on [docs/requirements.md](./requirements.md).

## Component Diagram

```mermaid
flowchart TD
    subgraph Trigger["Trigger Layer"]
        SCHED[Scheduler - cron]
        HOOK[Webhook Receiver]
    end

    ORCH[Pipeline Orchestrator]
    STATE[(Run State Store<br/>durable, WAL-mode SQLite)]
    HIST[(Fact History Store<br/>last-published facts)]
    NOTIFY[Notifier<br/>alerts on failure/auth error]

    subgraph Stage1["1. Template Ingestion"]
        TI[Template Ingestion Service]
    end

    subgraph Stage2["2. Repository Scanning"]
        RS[Repository Scanner]
    end

    subgraph Stage3["3. Intelligence Extraction"]
        SA[Static Analyzer<br/>manifest parsers]
        LLM[LLM Fact Extractor]
        FV[Fact Validator<br/>marks Not Found + flags regressions]
    end

    GATE[Human Review Gate<br/>opens review PR]
    PR[(GitHub Review PR)]
    REVIEWER[[Human Reviewer]]

    subgraph Stage4["4. Documentation Output"]
        MERGE[Section Merger]
        CHECK[Publish Integrity Checker]
        PUB[Confluence Publisher]
    end

    CONF_SRC[(Confluence Template Page)]
    GH[(GitHub Repo - main)]
    CONF_DST[(Confluence Target Page)]
    SECRETS[[Env Vars: GH_TOKEN, CONFLUENCE_TOKEN]]

    SCHED --> ORCH
    HOOK --> ORCH
    ORCH --> TI
    TI -- Confluence REST API --> CONF_SRC
    ORCH --> RS
    RS -- GitHub REST API --> GH
    RS -- scan failure --> NOTIFY
    ORCH --> SA
    ORCH --> LLM
    SA --> FV
    LLM --> FV
    HIST --> FV
    FV --> STATE
    FV --> GATE
    GATE -- opens --> PR
    PR -- reviewed by --> REVIEWER
    REVIEWER -- merge = approve --> PR
    PR -- merge webhook resumes --> ORCH
    ORCH --> MERGE
    MERGE --> CHECK
    CHECK -- integrity fail --> NOTIFY
    CHECK -- pass --> PUB
    PUB -- Confluence REST API storage-format XHTML --> CONF_DST
    PUB --> HIST
    PUB -- auth/rate-limit failure --> NOTIFY
    STATE -.-> ORCH
    SECRETS -.-> TI
    SECRETS -.-> RS
    SECRETS -.-> PUB
```

## Data Flow

1. **Trigger** (scheduled cron tick or inbound webhook) starts a new pipeline
   run in the **Pipeline Orchestrator**; a run record is created in the
   **Run State Store**.
2. **Template Ingestion Service** calls the Confluence REST API to fetch the
   template page, parsing its storage-format XHTML into a section structure.
3. **Repository Scanner** calls the GitHub REST API to pull the full contents
   of the `main` branch.
4. **Static Analyzer** parses dependency manifests (e.g., `package.json`,
   `requirements.txt`) for dependency versions; **LLM Fact Extractor** reads
   code/context for facts the static analyzer can't determine.
5. **Fact Validator** merges static + LLM output, compares it against the
   **Fact History Store** (facts published in the last successful run), and
   classifies each item as: new/verified, **Not Found**, unchanged, or
   **regression** (previously verified, now unverifiable because its source
   file/value disappeared). The classified draft is persisted to the Run
   State Store.
6. **Human Review Gate** opens a **GitHub Review PR** containing the draft as
   a diff file, showing additions, Not Found markers, and regressions as
   distinct, labeled categories. The run pauses (state = `pending_review`,
   durably persisted) until the PR is merged. Regressions specifically
   require an explicit reviewer decision (keep stale value / replace with
   Not Found / remove) — they are never auto-resolved.
7. A PR-merge webhook resumes the Orchestrator, which passes the approved
   draft to **Section Merger**, mapping facts into the ingested template's
   sections.
8. **Publish Integrity Checker** re-validates the merged, storage-format
   XHTML payload before publish: every claim must trace to a validated fact
   record or retain its literal Not Found marker. If the check fails (e.g. a
   marker was lost during merge), the run aborts and **Notifier** alerts —
   publish never proceeds on an unverified payload.
9. **Confluence Publisher** calls the Confluence REST API to update only the
   changed sections, then records the newly published facts in the Fact
   History Store for the next run's regression comparison.
10. Credentials (GitHub/Confluence tokens) are read once from environment
    variables at process start (NFR-02); rotation requires a process
    restart — token expiry surfaces as a 401 from the relevant API call,
    which the calling component (Repository Scanner / Template Ingestion
    Service / Confluence Publisher) reports to the Orchestrator as a
    distinct `auth_error` (not retried, unlike rate-limit 429s), failing the
    run and triggering **Notifier**.

## Components & Single Responsibilities

| Component | Responsibility |
|---|---|
| Scheduler / Webhook Receiver | Start a pipeline run on a schedule or inbound event. |
| Pipeline Orchestrator | Sequence the stages; track run state; resume after PR-merge approval; route failures to Notifier. Acquires an advisory file lock at startup (`dbPath + '.lock'`) to prevent two concurrent instances from corrupting the shared SQLite stores; releases the lock unconditionally on exit. |
| Run State Store | Durably persist run state (WAL-mode SQLite), drafts, and approval status across the async review pause; on process restart, Orchestrator reloads any in-flight/`pending_review` runs rather than losing them. |
| Fact History Store | Persist the last successfully published fact set per section, enabling regression detection on the next run. |
| Template Ingestion Service | Fetch and parse the Confluence template page structure. Compares the ingested section IDs against the previous completed run's snapshot (stored in Run State Store); if sections are added or removed the run pauses at `pending_review` so a human can verify section mapping before proceeding. |
| Repository Scanner | Fetch full `main` branch contents via GitHub REST API; on transient errors (5xx, secondary rate limit) retry with backoff, on permanent errors (401, 404) fail the run immediately and notify — never publish from an incomplete scan. |
| Static Analyzer | Parse dependency manifests for dependency versions. |
| LLM Fact Extractor | Extract facts from code context via LLM reading. On LLM API error (rate limit, outage, auth failure) degrade gracefully to an empty result set rather than aborting the run — Fact Validator then marks any LLM-only facts as "Not Found", making the degradation visible to the reviewer (Option A). |
| Fact Validator | Reconcile static + LLM output against Fact History Store; flag unverifiable facts as "Not Found" and stale-but-previously-verified facts as "regression". |
| Human Review Gate | Open a GitHub PR with the labeled draft (additions/Not Found/regressions) and a reviewer checklist for every regression; pause the run until the PR is merged; merge = approval, triggering resume via webhook. Retries PR creation on 429 rate-limit responses using the shared exponential-backoff retry utility. |
| Section Merger | Map approved facts into template sections; compute section-level diff. |
| Publish Integrity Checker | After merge, before publish: verify every claim in the final payload traces to a validated fact or an intact Not Found marker; abort and notify on mismatch. |
| Confluence Publisher | Write only changed sections back via Confluence REST API (storage-format XHTML); retry with backoff on 429, fail run (not partial-apply) and notify on repeated failure or 401; record published facts to Fact History Store on success. |
| Notifier | Alert operators on scan failure, auth error, rate-limit exhaustion, or integrity-check failure — required because scheduled/webhook runs are unattended. Default delivery channel is console/stderr (NFR-04); production deployments must inject a durable channel (Slack, PagerDuty, email). |

## Technology Choices (with trade-offs)

### Runtime
- **Node.js + TypeScript** (per NFR-01, non-negotiable).

### GitHub API client
- **Option A (recommended): Octokit (`@octokit/rest`)** — official SDK,
  handles pagination/rate-limits, well maintained.
- **Option B:** raw `fetch` calls — fewer dependencies but reimplements
  pagination/retry logic.

### Confluence API client
- **Option A:** thin custom wrapper over `fetch`/`axios` for the storage
  XHTML endpoints — full control, no dependency on a less-active package.
- **Option B:** community package (e.g., `confluence.js`) — faster to start,
  but adds a third-party dependency with unclear maintenance status; storage
  format XHTML edge cases may need to be worked around anyway.
- Recommendation: start with Option A for the narrow XHTML operations this
  tool needs.

### Trigger mechanism
- **Option A: `node-cron`** for scheduled runs — simplest, no inbound
  network exposure.
- **Option B: Express webhook endpoint** — enables event-driven runs (e.g.,
  on repo push), but requires signature verification and a publicly
  reachable endpoint.
- Recommendation: support both behind the same Orchestrator entry point so
  either can be enabled per deployment.

### Dependency-version extraction (static analysis)
- **Option A: custom manifest parsers** (`package.json`, `requirements.txt`,
  `pom.xml`, `go.mod`, etc.) — minimal footprint, precise for known formats.
- **Option B:** delegate to an existing SBOM tool (e.g., Syft) invoked as a
  subprocess — broader ecosystem coverage out of the box, but adds an
  external binary dependency and subprocess management.
- Recommendation: Option A initially; revisit Option B if repo ecosystems
  expand beyond hand-written parser coverage.

### LLM fact extraction
- **Option A:** OpenAI/Azure OpenAI API — mature tooling, usage-based cost,
  external vendor dependency.
- **Option B:** GitHub Models API — keeps within the GitHub ecosystem already
  used for repo scanning, but feature/model parity may lag.
- Trade-off is cost and vendor lock-in vs. ecosystem consistency; either is
  viable behind an internal extraction interface so the choice is swappable.

### Run state persistence
- **Option A: SQLite (file-based)** — zero extra infra, fits a
  single-instance tool; simplest to operate.
- **Option B: Postgres** — needed only if the tool must run as multiple
  concurrent instances or in a managed cloud environment.
- Recommendation: SQLite for current scope; migrate if concurrency/scale
  requirements emerge.

### Secrets
- All tokens (`GH_TOKEN`, `CONFLUENCE_TOKEN`) read from environment
  variables (NFR-02); never written to generated docs, drafts, or logs.

## Resilience & Integrity Decisions (added after design review)

- **Rate-limit / partial publish:** Confluence Publisher retries on 429 with
  backoff; if retries are exhausted mid-merge, the run fails atomically
  rather than leaving the target page partially updated — no partial-success
  state is committed to Fact History Store. Resume requires a fresh run
  (re-scan + re-review), not a blind retry of the same merge, since source
  facts may have changed since the failed attempt.
- **Deleted/stale source facts:** Fact Validator diffs against Fact History
  Store and labels previously-verified-now-unverifiable facts as
  **regression**, distinct from a first-time "Not Found". Regressions are
  surfaced explicitly in the review PR and require an explicit reviewer
  decision; Section Merger never silently drops or auto-replaces them.
- **Not Found integrity:** enforced by a dedicated Publish Integrity Checker
  stage between Section Merger and Confluence Publisher — this is a second,
  independent check (not a re-use of Fact Validator's earlier pass), so a
  merge-stage defect cannot silently launder a Not Found marker into an
  unmarked claim.
- **Run State Store durability:** backed by WAL-mode SQLite on persistent
  disk; Orchestrator reloads in-flight runs on startup so a crash during
  `pending_review` does not lose an approval-in-progress.
- **Human Review Gate mechanism:** PR-based — draft is opened as a GitHub PR;
  merge = approval; a merge webhook resumes the Orchestrator. Chosen over a
  Slack/CLI approval bot because it reuses existing Git review tooling and
  audit trail already available in this repo's workflow.
- **Repository Scanner failures:** transient errors (5xx, secondary rate
  limit) retried with backoff; permanent errors (401, 404 — e.g. repo
  renamed/deleted) fail the run immediately via Notifier rather than
  publishing from an incomplete scan.
- **Auth token expiry/rotation:** tokens are read once from environment
  variables at process start; a 401 from any API call is treated as a
  distinct `auth_error` (not retried like a 429), fails the run, and alerts
  via Notifier. Rotating a token requires a process restart — an accepted
  operational trade-off given NFR-02's env-var requirement.
  - **Runbook:** to rotate a token: (1) update the environment variable, (2)
    restart the process — `resumeIncompleteRuns` will pick up any
    `pending_review` run that was in flight when the old token expired.
- **Webhook signing secret provisioning:** until the HMAC signing secret is
  provisioned (impl-plan.md task 8), the webhook trigger path fails closed
  (all inbound webhook events are rejected). Use the cron scheduler as the
  primary trigger in the interim. Assign credential provisioning to a named
  owner before enabling webhook-based triggering in production.

## Open Items / Not Found
- Webhook event source (e.g., GitHub push event vs external cron service):
  use the built-in `node-cron` scheduler until a specific inbound event
  source is confirmed. Both paths are implemented behind the same Orchestrator
  entry point.
- Notifier production channel: console/stderr is the default (NFR-04).
  A durable channel (Slack, PagerDuty, email) must be selected and injected
  before production deployment.
