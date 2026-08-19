# Requirements – Automated Documentation Sync Tool

## Source
- Repo purpose: reads Confluence/Word source docs, scans the target GitHub
  repo, extracts technical facts, and publishes accurate documentation back
  to Confluence (per `.github/copilot-instructions.md`).

## Scope
Four-stage pipeline: Template Ingestion → Repository Scanning → Intelligence
Extraction → Documentation Output.
Out of scope: JIRA as a data source (Confluence template + GitHub repo only
for this scope).

## Functional Requirements

### FR-01: Template Ingestion
- The tool ingests a Confluence page via the Confluence REST API, which
  defines the target documentation's structure/sections.
- A run may be triggered by any of the following mechanisms:
  - **Scheduled**: a cron expression evaluated by the in-process scheduler
    (`node-cron`).
  - **Webhook**: an inbound HTTP event verified via HMAC-SHA256 signature.
  - Both trigger paths invoke the same Pipeline Orchestrator entry point;
    the implementation is neutral to trigger source.

### FR-02: Repository Scanning
- The tool scans the full contents of the target GitHub repo via the GitHub
  REST API.
- Scanning targets a single branch: `main`.

### FR-03: Intelligence Extraction
- The tool extracts dependency versions as technical facts from the scanned
  repo content.
- Extraction uses a combination of static analysis/parsing and LLM-based
  reading of the code.
- Per Strict Fact Mode, any fact that cannot be verified in the source repo
  or source document must be recorded as "Not Found" rather than invented.

### FR-04: Human Review Gate
- After Intelligence Extraction, the pipeline stops and presents a
  draft/diff of the proposed documentation changes.
- The pipeline must not proceed to Documentation Output until a human
  approves the draft/diff.

### FR-05: Documentation Output
- On approval, the tool publishes to Confluence via the Confluence REST API
  using storage-format XHTML.
- The tool merges/updates only the changed sections of the target Confluence
  page, preserving any other manually-added content on that page.

## Non-Functional Requirements

### NFR-01: Technology
- Implemented in Node.js/TypeScript.

### NFR-02: Credential Handling
- GitHub and Confluence API tokens are supplied via environment variables.
- Tokens/secrets must never appear in generated files or logs.

### NFR-03: Auditability
- Generated documentation output must clearly indicate any fact recorded as
  "Not Found" so reviewers can identify unverifiable claims.

### NFR-04: Failure Notification
- The tool must alert operators on any unattended-run failure (scan error,
  auth error, rate-limit exhaustion, integrity-check failure).
- Default delivery channel: console/stderr (sufficient for local and CI use).
- Production deployments must replace the default with a durable channel
  (email, Slack, PagerDuty, or equivalent) by injecting a concrete
  `NotificationChannel` implementation.

## Open Items / Not Found
- Handling of merge conflicts between manual Confluence edits and tool
  updates to the same section: Not Found — not specified in this story.
