# Batch 13 baseline (at 16bc70f6, before any edit)

- Full suite: the commander's run at 36dba4c1 stands (2598 tests, 41 PowerShell-only failures); the failing names are batch 12's list, `docs/aegis/demo/evidence/batch12/battery-final/`, as batch 12d compared against.
- `tool-server-tests.txt`: `node --test scripts/mcp/aegis-tools/*.test.js`, 69 of 69 pass.
- `answers-desk-judged-tests.txt`: the answer, desk, judged, entry point, lint and repository tests, 617 of 617 pass. One long dash a test name printed is written as a hyphen (the repository's rule).
- `ladder-audit-check.txt`: `node scripts/lint/ladder-audit.js --check`, exit 0, 157 sections.
- Answer baseline: the dev judged run of batch 12d, `docs/aegis/demo/evidence/batch12d/judged-dev-run/` (82 cases; 8 pass with the checks at its head).
