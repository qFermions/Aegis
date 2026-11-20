# Batch 13: /security-review on feat/batch13-answer-shape

Range: `16bc70f6...316946ef`, the evidence folder left out. Run on 2026-11-19 by the skill's method: one sub-task finds vulnerabilities (an Opus worker at high effort, read-only), then one sub-task per finding filters false positives. REVIEW.md was read first. First focus: the shape check of task 1, then the typed host cap of task 6, then the rest of the code, then the rules and runbooks.

## Result

No issues. The first pass reported no finding, so no filtering pass was needed.

## What was examined and found sound

- Answer text never reaches a shell, a path, an eval or a require (`scripts/demo/shape-hook.js`, `shape-check.js`): it is parsed as JSON and read by regular expressions only. The hook's path and the state file's path come from the launcher.
- The text sent back to a session and the fault line hold fixed rule ids, slot labels, mode names and numbers, never the answer's own words.
- The send-back gives a session no new capability: fixed text, at most two sends per prompt, counted against the CLI's own prompt id.
- The answer cannot forge the hook's output: the hook prints one object it builds itself.
- The state file sits in a new folder only its owner can open; it is written as a new file and renamed, so a link in its place is replaced, not followed; a folder in its place makes the hook fail open. The session has no write tool and its reads of the folder are denied in both forms of the path (shown by building the session's arguments and printing the deny rules).
- Nothing prints the environment or a secret.
- The typed host cap only refuses: it runs after a typed match, so it opens nothing that was refused before; case, a trailing dot, IPv6 brackets, IDN names and redirect hops at worst count one host twice.
- The three narrowed checks, the audit lines counted as calls, the "Read-back:" label, the report code, the ask-aegis results folder rule and the desk's typed-file fallback: each is as narrow as its task, or tighter than before.
- The rules and runbooks hold no instruction to execute, no lookup of a host nobody typed, and no real secret.

## Noted, not a finding

- Rule 1 of answer-format section 10 makes a lookup of a host the ticket gives the default. A host a hostile ticket names and does not mark as suspect gets a web or certificate lookup, which shows whoever runs that host the operator's public address and when the ticket was handled. The tool enforces this as batch 12d designed it (a typed host is in scope, pasted evidence counts as typed, at most five such hosts since this batch). Listed for the owner in the report.

## Older than this branch

- Every deny rule of the session wall ends in `<dir>/**`; that the CLI matches that form is an assumption older than this batch (shown in real sessions in batch 12d).

## What this did not check

- No live session was run by the reviewer, so it did not confirm that the CLI honours the hook's exec form or the deny rules at run time (the builder's real sessions show the hook firing: `task1/real-sessions.md`).
- The tool sets of subagents a session may start come from before this branch and were not reviewed.
