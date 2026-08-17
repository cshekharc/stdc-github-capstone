---
description: Run the capstone's 7-point review checklist
agent: code-reviewer
---
Review the current diff against docs/requirements.md and evaluate each area,
answering the specific question for each:
1. Correctness — does each component behave as specified in requirements.md?
2. Security — are secrets excluded from output? Is user input validated?
3. Error Handling — are API failures, missing files, empty repos handled gracefully?
4. Test Coverage — happy path AND 'Not Found'/missing-field edge cases?
5. Code Clarity — self-explanatory names, logic clear without comments?
6. DRY — any duplicated logic that should be refactored into a shared function?
7. Dependency Safety — any known-vulnerable package versions?
Produce a pass/fail per item with specific file references for any failure.