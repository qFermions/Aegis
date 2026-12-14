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

## Part 2: `c61f2ea7...e931b071`, apps and scripts (the wall fixes A2 to A5, B1, B2, B4)

Finder: a `/security-review` sub-task (Opus, high; workers.md row 44), read-only on `.claude/worktrees/b16-break` at `f9538193`, told the one known item (the wider fold also serves decisions that allow; code review round 2, H-CR2). Read: the full diff, `backends.js` 1 to 240 and 380 to 410, `paths.js` 1 to 141, `config.js` 1 to 146, `guides.js` 1 to 94, `retrieval/run.js` 70 to 160, `thread/run.js` 85 to 130, and every caller of `readDenyRules`, `excludedMemoryFiles`, `isolationArgs` and `foldCase`. Ran: paths 7 of 7, backends 20 of 20, git-wall 15 of 15, config 16 of 16, guides 5 of 5.

**No finding above the bar.** Per change, why it refuses no less than before:
1. `holdsRepo` and `denyListed`: the old loop moved into a function, the same skip; its weakening comes only from the fold (the known item).
2. B1 `inWorktree`: the folded compare keeps every pair the exact compare matched, and the part below the worktree keeps its spelling (NFC does not compose across `/`; final sigma treats `/` as a word end). The finder's check: 42 paths, 0 misses (`security-r2-part2/fold-prefix.js.txt`, rerun at `f9538193`: `security-r2-part2/fold-prefix-out.txt`, "pairs 42 mismatches 0").
3. B2: a new branch that only adds rules; its skip needs both forms inside a folder denied whole, matched exactly.
4. A5 NFC and NFD rule forms: only add rules; no canonical decomposition yields a character `ruleUnsafe` refuses.
5. B4: refuses, so a run fails closed.
6. A2, A3 `sameFile`: an added refusal after the path compares, which stay.
7. A4 `nlink > 1`: skips more pages; the real-path containment check is unchanged.
8. `foldCase` at every refusing caller refuses more.

Below the bar (confidence): `sameFile` on a volume with unstable inode numbers could refuse a good config or miss a link, the path compare still applies (2); a hard link made between `statSync` and `readFileSync` in the guide search (2); B2 builds its whole-folder list from the given repository path only, which can only deny more (1); the A5 forms skip a second `ruleUnsafe`, no mapping yields an unsafe character (1); B2 and B4 stop a run whose path holds an unsafe character (1); `retrieval/run.js:138` uses the wide fold for scoring only (1).

Not checked by the finder: whether the CLI matches deny rules by code points (B6b); Windows (`path.relative` folds case there, NTFS does not fold Unicode form); whether `company.js` stats the same path the lookups read.
