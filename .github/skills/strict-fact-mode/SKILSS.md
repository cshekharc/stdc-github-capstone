---
name: strict-fact-mode
description: Use for any code or doc-generation step that outputs claims about the target system.
---
- Every generated statement must be backed by an extracted fact object with a
  source citation.
- If no fact supports a statement, output must literally say "Not Found" — never
  a plausible-sounding guess.