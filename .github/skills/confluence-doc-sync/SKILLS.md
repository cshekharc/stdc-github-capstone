---
name: confluence-doc-sync
description: Use when writing code that reads from or publishes to Confluence via API.
---
- Confluence REST calls must use the storage-format XHTML body, not Markdown.
- Auth via API token in env var CONFLUENCE_TOKEN — never hardcode.
- Rate-limit: batch page updates, respect 429 with exponential backoff.
- See scripts/confluence-client-example.py for the reference client pattern.