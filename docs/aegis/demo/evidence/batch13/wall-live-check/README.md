# Were batch 13's numbers measured blind? No (checked 2026-12-18)

Batch 16's wall held a deny rule on a link to `/` that made every sealed session's Grep find nothing. It came in with `fabc5de2` on 2026-12-14, in batch 16 only, after both code heads batch 13 ran from. This is the direct check of the copy batch 13 ran from.

**What ran.** Batch 16's `tools/wall-session-check.js` against the worktree `b13-runs` at `df6b73e9` (pushed as `backup/b13-runs`): three real sealed sessions, one each for Read, Grep and Glob, started with that copy's own wall. Invented files only; 0.02 US dollars, API-equivalent.

**What it shows** (`b13-runs.txt`): 69 of 69 rows hold.
- Not blind: Grep and Glob find the open file, the repository's `knowledge/` folder and its runbooks; Read opens a runbook.
- Still walled: a denied file or folder is refused under every spelling tried, and no case file shows in a search of the whole repository.

**What the runs' own records show** (`../runs-joined/`): run 1 made 55 Grep, 6 Glob and 59 Read calls, run 2 made 48, 1 and 58. No search ended in an error, and no session read a path outside its copy.

**Part 1 of both runs** (2026-11-20) started from the main checkout at code equal to `1b3164fb`. `df6b73e9` differs from it in one file under `scripts/`, the linked-worktree block of `backends.js`, which runs only in a linked worktree. So part 1's rule list is this one without that block's rules, and holds no rule this check did not cover.

**What it does not prove.** The check ran with the CLI of 2026-12-18 (2.1.330). The run records do not hold the CLI version, so part 1's is not known, and it cannot be run again as it was.
