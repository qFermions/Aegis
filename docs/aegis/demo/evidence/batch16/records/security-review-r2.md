# Batch 16, security review round 2 (diff only, after round 1 at `25039410...ed505f2e`)

## Part 1: `ed505f2e..293eb306`, apps and scripts (the claim fixes C1 to C5 and the names fix)

Finder: a `/security-review` sub-task (Opus, high; workers.md row 41), read-only on `.claude/worktrees/b16-break` at `293eb306`; about 450 lines read (the 447-line diff of code and tests, charter.js in full, outbox.js 1 to 60, contract.js 40 to 110, answer.js 260 to 350). Probes it ran (read-only): `named()` true for a, 1 and " x ", false for U+200B, U+3164, U+00AD, U+E0041, U+FFA0 and U+115F; `userMessageProblems()` on 7 sentences.

**No finding above the bar.** Below it, for the record:
1. `scripts/demo/answer.js:331-334`, the `denied` exemption: "No problem your password was reset." (no comma) passes the done-claim check; "No worries, your password was reset." is caught. Not a regression (that form was not caught at all before this diff); sent to claims fix round 3 (workers.md row 42).
2. `apps/slack/src/charter.js:13`, the new `require('./outbox.js')`: no cycle (outbox.js requires only threads.js, which requires only Node built-ins); had `named` come back undefined, `autoPostAllowed` would throw, not allow.
3. `charter.js:40`, `decided_by` through `named()`: strictly tighter; the owner_allowed, date and exact-workspace checks unchanged.
4. `outbox.js:23-27` and `page.js:214-218`: only refuse invisible or blank names; the token and Host checks unchanged.
5. `contract.js:77-83`: the lookup-claim block now also runs on an account-state sentence; lookup sentences are checked as before; `ACCOUNT_STATE_CLAIM` has no `g` flag, so no `lastIndex` state carries over.
6. `claims.js:40-49, 61-68` and `answer.js:279-285`: patterns only added, none removed or narrowed.

Not checked by the finder: the test suites (not run); the review page's escaping and token handling (unchanged here, round 1); the new claims.js patterns beyond reading.

## Part 2: the wall fix

Follows when `wip/b16-br2-wall` is merged.
