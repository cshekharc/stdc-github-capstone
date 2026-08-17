# Project: Automated Documentation Sync

## What this repo does
Reads Confluence/JIRA/Word source docs, scans the target GitHub repo, extracts
technical facts, and publishes accurate documentation back to Confluence.

## Non-negotiable rules
- **Strict Fact Mode**: never invent an API, config value, or behavior that isn't
  verifiable in the source repo or source document. If unknown, write "Not Found."
- All agent output that becomes a committed artifact (requirements.md,
  architecture.md, etc.) must be reviewed by a human before commit.
- Secrets, tokens, and credentials must never appear in generated files or logs.
- Every code change needs an accompanying test.
- Follow existing repo conventions (see /src for style) before introducing new ones.

## Workflow
This repo follows an 8-stage Agentic SDLC. Each stage has a dedicated custom agent
(.github/agents/) and prompt file (.github/prompts/). Use them in order:
requirements-analyst → architect → design-reviewer → planner → implementer →
code-reviewer → verifier → release-manager.