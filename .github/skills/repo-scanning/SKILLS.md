---
name: repo-scanning
description: Use when writing code that scans a target repository for facts to document.
---
- Use the GitHub API (not `git clone` + grep) for scanning where possible, to
  respect rate limits and avoid pulling full history.
- Extracted facts must retain a source pointer (file path + line range) for
  traceability into the final doc.