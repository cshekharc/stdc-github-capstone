# Implementation Plan – Automated Documentation Sync Tool

Derived from [docs/architecture.md](./architecture.md). Ordered by dependency,
not convenience. Each task is scoped to ship with its own test. Tasks blocked
on Confluence API credentials being provisioned are explicitly flagged.

| # | Task | Depends On | Blocked (Y/N + reason) | Est. Complexity |
|---|---|---|---|---|
| 1 | Project scaffolding: Node.js/TypeScript setup, lint, test runner | — | N | S |
| 2 | Config/secrets loader: read `GH_TOKEN`, `CONFLUENCE_TOKEN` from env vars, validate presence at startup | 1 | N | S |
| 3 | Run State Store: WAL-mode SQLite schema, durable read/write of run state | 1 | N | M |
| 4 | Orchestrator resume-on-startup: reload in-flight/`pending_review` runs from Run State Store | 3 | N | M |
| 5 | Fact History Store: schema + read/write of last-published facts per section | 3 | N | S |
| 6 | Pipeline Orchestrator core: state machine for run creation/stage transitions | 3 | N | M |
| 7 | Scheduler trigger: `node-cron` integration invoking Orchestrator | 6 | N | S |
| 8 | Webhook Receiver: endpoint + signature verification invoking Orchestrator | 6 | Y – needs webhook signing secret provisioned | M |
| 9 | GitHub API client wrapper (Octokit) authenticated via `GH_TOKEN` | 2 | Y – needs GitHub API token provisioned | S |
| 10 | Repository Scanner: fetch full `main` branch contents | 9 | N | M |
| 11 | Repository Scanner error handling: retry/backoff on transient errors, fail-fast + `auth_error` on permanent errors | 10 | N | S |
| 12 | Confluence API client wrapper (storage-format XHTML) authenticated via `CONFLUENCE_TOKEN` | 2 | **Y – blocked on Confluence API credentials being provisioned** | M |
| 13 | Template Ingestion Service: fetch + parse Confluence template page into section structure | 12 | **Y – blocked on Confluence API credentials (task 12)** | M |
| 14 | Static Analyzer: dependency-manifest parsers (`package.json`, `requirements.txt`, etc.) | 10 | N | M |
| 15 | LLM Fact Extractor: extract facts from scanned code via LLM | 10 | N – needs its own LLM API key (separate from Confluence) | M |
| 16 | Fact Validator: merge static + LLM output; tag "Not Found"; classify regressions against Fact History Store | 14, 15, 5 | N | M |
| 17 | Human Review Gate: open GitHub PR with labeled draft (additions / Not Found / regressions) | 16, 9 | N | M |
| 18 | PR-merge resume handling: webhook-triggered Orchestrator resume on PR merge | 17, 8 | Y – depends on Webhook Receiver (task 8) | S |
| 19 | Section Merger: map approved facts into ingested template sections; compute section-level diff | 18, 13 | **Y – transitively blocked via task 13 (Confluence credentials)** | M |
| 20 | Publish Integrity Checker: verify every claim traces to a validated fact or intact Not Found marker before publish | 19 | **Y – transitively blocked via task 19 → 13 (Confluence credentials)** | M |
| 21 | Confluence Publisher: write changed sections only; retry on 429; fail atomically on exhausted retries/401 | 20, 12 | **Y – blocked on Confluence API credentials being provisioned** | M |
| 22 | Confluence Publisher write-back: record newly published facts to Fact History Store on success | 21, 5 | Y – depends on task 21 | S |
| 23 | Notifier: alert on scan failure, auth error, rate-limit exhaustion, integrity-check failure | 6 | Y – delivery channel (email/Slack/PagerDuty) undecided, per architecture.md Open Items | S |
| 24 | End-to-end integration test: full pipeline dry run against a test Confluence space and test repo | 11, 17, 21, 23 | **Y – blocked on Confluence API credentials being provisioned (test space access)** | L |

## Notes
- Tasks 12, 13, 19, 20, 21, 22, and 24 are all blocked, directly or
  transitively, on Confluence API credentials being provisioned — this is
  the critical-path blocker for reaching a working end-to-end pipeline.
- Tasks 1–11 and 14–17 have no Confluence dependency and can proceed in
  parallel while credentials are being provisioned.
- Task 23's blocker (Notifier delivery channel) is a product decision, not
  a credentials issue, and can be resolved independently.
