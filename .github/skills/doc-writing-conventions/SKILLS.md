---
name: doc-writing-conventions
description: Use when producing any docs/*.md artifact (requirements, architecture, design-review, impl-plan) to keep formatting and traceability consistent across the SDLC.
---
- Start every doc at H2; H1 is reserved for the title shown in Copilot Chat.
- Every claim must be traceable: link back to the requirement ID, architecture section, or source file it came from.
- Never state something as fact if it wasn't explicit in the source — mark it `**Not Found**` or `**Needs clarification**`.
- Prefer tables over prose wherever there are more than 3 comparable items (requirements, risks, tasks).