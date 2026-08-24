---
description: Start or resume the full 8-phase SDLC pipeline. The orchestrator detects the current state, delegates to the right specialist agent, and pauses for your approval at each phase boundary. Pass a user story or 'status' to check progress.
---

Use the orchestrator agent to manage the pipeline from its current state.

$ARGUMENTS tells the orchestrator what to do:
- If empty or "start": detect phase state and begin/resume the pipeline.
- If "status": print the full pipeline state table without running anything.
- If it starts with "APPROVED": record the approval and advance to the next phase.
- If it starts with "REJECTED": record the rejection with reason and re-run the current phase.
- If it is a user story (multi-sentence text): treat it as Phase 1 input and start the requirements phase.

Input: $ARGUMENTS
