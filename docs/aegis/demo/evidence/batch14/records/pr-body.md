**Not ready.** Open: retrieval run 1 part 2 and run 2 (task 6), the two judged dev runs at this head (task 8), the senior specialist on the retrieval choice, the batch report and the fresh-context evidence reviewer. Every model run waits on the owner's `claude auth login` (the CLI login ended on 2026-12-13). Stacked on #22 (batch 13).

## What and why
Batch 14 of the run: the team and retrieval. It adds four worker cards with pinned model and effort (builder, scout, breaker with a Bash hook that allows only `node --test` on relative test files, senior specialist), a retrieval experiment (an evaluator frozen before any candidate, a runner, today's search as the baseline and two candidates on their own branches, a decision rule that integrates only a winner beyond the run-to-run spread), a rules register for the standing rules with a CLAUDE.md pointer that does not grow it, and a replay test that runs old and current wording on five scenarios against a fake environment server and counts actions. The retrieval decision so far is **none yet: today's search stays** (`docs/aegis/batch14/retrieval-decision.md`), because the runs counted different cases.

This branch also carries batch 13's battery record `811036d2`, which is not on `feat/batch13-answer-shape` yet; it goes out with batch 13's next push.

## Testing
- Full battery at this head `9f8de1d2`: `TMPDIR=/private/tmp bash docs/aegis/demo/evidence/batch9/tools/battery.sh <out>`: 2766 tests, 2724 pass, 41 fail, 1 skipped, in the plain run and in the socket-tripwire run. Failing names compared with `node docs/aegis/demo/evidence/batch13/tools/compare-failing.js <node-test.txt> docs/aegis/demo/evidence/batch12/baseline/failing-names.txt`: SAME 41 NAMES in both runs (the PowerShell tests; this Mac has no pwsh). release-boundary-check exit 0, replay-demo exit 0.
- The first battery at `dda4ba10` failed 2 names beyond the 41 (`scripts/demo/wiring.test.js`: a capture holding an absolute test path, two captures holding the long dash `scripts/dev/claim.js` prints). Fixed in `9f8de1d2` by masking the captures; the test then passes 7 of 7. The long dash in claim.js itself is listed in the batch report as a bug in a file this branch does not edit.
- `node scripts/lint/ladder-audit.js --check`: 157 sections audited, the fixed scope passes, exit 0.
- Suites at the merges: 238 of 238 at `58ab28eb` (code review fixes), 318 of 318 at `d93c0530` (batch 13 merged in).
- Not run, and why: the two judged dev runs over the 82 cases at this head, and retrieval run 1 part 2 and run 2 (each session fails on the expired CLI login); a local Windows run (CI's windows-latest job covers it).
- Every retrieval and replay number in this branch is simulated: sealed sessions over the dev cases, and a fake environment server for the replay.

## Risk tier
`node scripts/risk_tier.mjs origin/feat/batch13-answer-shape`:
```
tier=C
.claude/agents/breaker.md
.claude/agents/builder.md
.claude/agents/scout.md
.claude/agents/senior-specialist.md
CLAUDE.md
```

## How to revert
Before merge: close this pull request; `feat/batch13-answer-shape` is unchanged. After merge into `feat/batch13-answer-shape`: `git revert -m 1 <merge commit>`. That removes the four worker cards, the breaker hook, the retrieval runner and candidates, the rules register and its CLAUDE.md pointer, and the replay test; no data format, dependency or config outside these files changes.

## Review
- Security review round 1 (focus: the breaker hook and the replay server): one finding kept (a custom `--test-reporter` module could run through the hook), fixed with a red test first (`607c882f` test, `9da6c20e` fix, merged `0be0c081`). Record: `docs/aegis/demo/evidence/batch14/security-review.md`.
- Code review round 1 (xhigh, tier C): 8 findings. Fixed, each with a red test first: F1 `add87b3c`/`13086600`, F2 `ee7e8a69`/`de77f232`, F4 `1cba3be2`/`6adb70c0`, F8 `8179f9e3`/`e0463c1b` (merged `58ab28eb`); F5 `5a8863e8`/`f446942b`, F6 `f97e0c4c`/`730a130f` (merged `0be0c081`); F3 (a session from a linked worktree could read the main checkout's grading files) fixed in batch 13 (`9c7f4efa`), merged here as `d93c0530`. Closed with a reason: F7 (the test pins CLAUDE.md at 19,722 bytes; a check may only refuse more, raising the cap is the owner's decision), checks.md row F-CR1-F7.
- Round 2, diff only: no new finding (read by the boss; not a fresh-context run). The evidence reviewer is still owed.

## Actions outside the working copy
- Push: `feat/batch14-team-and-retrieval` created at `9f8de1d2` (new branch).
- This draft pull request.
- Model sessions (`claude -p`, on the owner's subscription; API-equivalent cost): retrieval run 1 part 1, today 15.64, keyword-index 22.19, lane-router 19.72 US dollars; the part 2 reruns stopped on the expired login at 0 dollars; the wording replay run, 20 sessions, 1.33 US dollars.
- Installs: none. No dependency change. No other network write.

🤖 Generated with [Claude Code](https://claude.com/claude-code)
