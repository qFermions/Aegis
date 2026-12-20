# Batch 16, the evidence reviewer (records)

The reviewer: Opus, high, read-only (workers.md row 61), run once on 2026-12-14 on the saved files at `82ae6e30` and the untracked report draft. Its report came back to the boss as text; this file is the boss's record of each finding, the file it was checked against, and what was done. 24 findings: 13 wrong claims, 4 with missing evidence, 6 omissions and 1 privacy point (the reviewer's own summary counts 5 with missing evidence, the privacy point among them). Every thread and run number in batch 16 is simulated.

| # | Finding | Checked against | Done |
|---|---|---|---|
| 1 | Security review part 4 "refused less on none" (report, checks.md H-SR2, workers.md row 56) | `security-r2-part4/fuzz-out.txt`, last line: "new refuses less on 2", two hand-built sentences recorded below the bar | corrected in all three |
| 2 | Explainer: the charter line is "refused until you fill in your name and the date" | `task26/doc-line-check.txt`: with the date filled in and `[OWNER_NAME]` left, the line is allowed | explainer corrected; added to decision 11 (refuse a name in square brackets) |
| 3 | Report, round 2: "its table holds 23 rows"; B6 missing from the counts | `breaker.md` round 2 wall table: 24 rows; B6 held for content, its listing noted | row rewritten |
| 4 | Report, round 5: "wall 24 held or known" | `breaker.md` round 5 wall: 20 held, 3 known, 1 availability only | corrected |
| 5 | Round 5 outbox: row 28 counted as held and as minor | `breaker.md` round 5 outbox header and findings; workers.md row 57 | `breaker.md` and the report: 19 held, 3 minor |
| 6 | `breaker.md` round 5 wall: rows 20 and 21 to "owner decision 25" | report decision 27 | corrected to 27 |
| 7 | Decision 23 leaves out round 5 wall row 32 | `breaker.md` round 5 wall, row 32 | added to decision 23, `breaker.md`'s findings and H-T23f |
| 8 | Section 10 leaves out two task 21 probe findings | `task21/probes.txt`, probes 1 and 2 | added to decision 12, with the d1 finding worded from probe 3 |
| 9 | Claims fix round 5's diff numbers had no saved file | none saved | `breaker-r5/claims-fix/merge/diffstat.txt`: claims.js +10 -2, contract.js +4 -4, contract.test.js +42 |
| 10 | "ran its own check of every A and B form" | `breaker-r5/claims-fix/merge/boss-check.txt`: three forms of A, two of B | corrected |
| 11 | Decision 14: "every claims break in four breaker rounds but one was a neighbour" | `breaker.md` rounds 4 and 5, findings | reworded |
| 12 | Decision 18 sourced to "round 2" | `breaker-r2/README.md`: security review round 1, below the bar | corrected |
| 13 | H-SR2: the items below the bar carry "a confidence each" | `security-review-r2.md` part 1: none carries one | "in parts 2 to 5, part 1's without" |
| 14 | Capability map row 146: "every draft kept in the outbox" | `task20/merge/smoke-after.txt`: 12 posts to the fake Slack after the runner's simulated approvals | corrected |
| 15 | Explainer: "2 to 4 asker turns each" | `task19/counts.md`: 12 threads of 2 turns, 18 of 3 | "2 or 3" |
| 16 | Explainer states as done what the thread runs have not measured | checks.md H-T20b (unresolved); map row 149 | reworded: Aegis "is asked to draft"; how real drafts do waits on the runs |
| 17 | Explainer does not say the `.cmd` file never ran on Windows | map row 151 (partial) | added |
| 18 | "3.86 US dollars" without its label | `batch15/demo/measures.md`: API-equivalent | label added |
| 19 | PR #24's body: "two lines changed"; "no CI ran at `0be76dfd`" | the live body against the boss's copy from before batch 15's close: more than two lines differ, and no copy from just before the post-CI edit was kept; `gh run list`: runs at `9145aeb0` and `25039410` only | reworded; `records/pr24-body-at-close.md` and `records/pr24-runs.txt` saved |
| 20 | Dependencies unchanged, no saved file | none saved | `records/deps-25039410-82ae6e30.txt` (no change) |
| 21 | What three commit messages said, not saved | none saved | `records/commit-messages-cited.txt`, with `9f522b6a`'s, which workers.md row 9 cites |
| 22 | Round 4's owner decisions leave out 12 | `breaker.md` round 4 findings (rows 24 to 27) | added |
| 23 | `PROJECT_STATE.md`: batch 15 CI "see #24" | `records/pr24-ci-at-25039410.txt`: six checks, all success, windows and ubuntu | "green, ubuntu and windows" |
| 24 | The account name in saved job and pull request addresses | 33 files under `docs/` already hold it, batches 13 to 15's records among them; it is the repository's own address and every commit's author name | kept; masking it everywhere is the owner's call |

Omissions also applied: the round 2 row names decisions 10, 11 and 17; the report's outcome and the explainer qualify "no draft left the outbox without approval" with "while auto-post was off" and name the two gaps left for the owner (decision 10, by design today; decision 28, a race; first written as "two gaps by design" and corrected before the push), as `PROJECT_STATE.md`'s line and map row 154 now do; workers.md row 38 names its outcome; the explainer says the first breaker round ran after the main merge.

What the reviewer could not check, checked by the boss on 2026-12-14: `charter-decision.md` is 4622 bytes; `CLAUDE.md` is 19,721 bytes; of the 41 failures at `82ae6e30`, 38 fail on "PowerShell is required" and 3 in `runPowerShell`; `reply-contract.md` has 116 lines; H-T19b's commit times hold (`a8cd464b` 15:51:33, `cd544739` 16:22:45, `7435c27b` 17:44:32, all -0800, and `a8cd464b` is the threads file's only commit); workers.md row 9's 128 of 128 is in the merge commit's message, and row 11's 142 and 26, then 165 and 27, are in `task24-wire2/baseline-unit.txt`, `baseline-e2e.txt` and `merge/suites.txt`; `app.js` 143 to 158 sends the draft object it holds in memory, as decision 28 says.
