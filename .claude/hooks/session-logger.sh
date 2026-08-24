#!/usr/bin/env bash
# PostToolUse hook (matcher: Write|Edit)
# Auto-appends a structured entry to docs/session-log.md whenever a phase
# artifact is written. This is the passive logging path — the orchestrator
# also calls the logger agent for richer context entries.
# Exit 0 always (never block the original write).

input=$(cat)
file_path=$(echo "$input" | jq -r '.tool_input.file_path // empty')
tool_name=$(echo "$input" | jq -r '.tool_name // "Write"')
timestamp=$(date -u +"%Y-%m-%dT%H:%M:%SZ" 2>/dev/null || echo "n/a")

# Map file path to phase label
case "$file_path" in
  *docs/requirements.md)       phase="1 - Requirements";  event="PHASE_COMPLETE" ;;
  *docs/architecture.md)       phase="2 - Architecture";  event="PHASE_COMPLETE" ;;
  *docs/design-review.md)      phase="3 - Design Review"; event="PHASE_COMPLETE" ;;
  *docs/impl-plan.md)          phase="4 - Impl. Plan";    event="PHASE_COMPLETE" ;;
  *src/*)                      phase="5 - Implementation"; event="AGENT_CALLED"  ;;
  *docs/code-review.md)        phase="6 - Code Review";   event="PHASE_COMPLETE" ;;
  *docs/verification-report.md) phase="7 - Verification"; event="PHASE_COMPLETE" ;;
  *docs/session-log.md)        exit 0 ;;  # never log the log itself
  *)                           exit 0 ;;  # unrelated file — skip
esac

log_file="docs/session-log.md"
header="# SDLC Pipeline Session Log

| Timestamp (UTC) | Phase | Event | Actor | Summary | Outcome |
|-----------------|-------|-------|-------|---------|---------|"

row="| ${timestamp} | ${phase} | ${event} | hook:${tool_name} | ${file_path} written | Awaiting human approval |"

if [ ! -f "$log_file" ]; then
  printf '%s\n%s\n' "$header" "$row" > "$log_file"
else
  echo "$row" >> "$log_file"
fi

exit 0
