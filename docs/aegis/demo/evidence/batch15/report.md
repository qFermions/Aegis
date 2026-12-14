# Batch 15 report: the Slack front door in simulation

Every run number here (the demo, the fake Slack end-to-end checks, the dev runs) is simulated: a fake Slack on 127.0.0.1, fake directory, Jamf and Fleet adapters, and sealed sessions. Nothing reached a real Slack workspace, tenant or person. The battery, license and line counts are measurements of the repository itself.

## 1. Actions outside the working copy
- Push (allowed by the run charter): `feat/batch15-slack-front-door` created at `9145aeb0` (new branch, after the battery passed there), fast-forwarded to `0be76dfd` after the battery passed there (`records/pr24.json` shows the PR head). The corrections below go on top after a battery at their own head.
- Draft pull request #24 (allowed by the run charter), base `feat/batch14-team-and-retrieval` (`records/pr24.json`).
- Model sessions (`claude -p`, on the owner's subscription; API-equivalent cost as the CLI reported; simulated): the demo, 8 sealed sessions, 3.86 US dollars (`demo/measures.md`). Review and fix workers ran inside this session, not priced apart.
- Installs: batch 15's builder ran `npm install --save-exact @slack/bolt@5.1.0` from the npm registry on 2026-11-20 (`core/licenses.txt:2`; the lock file is commit `fa2fa262`), and CI runs `npm ci` for the same 109 packages on every run (`core/ci-install.txt`). This run, after its adoption, downloaded nothing; it copied that folder between local worktrees.
- No Slack token, no app install, no message to a person, no real workspace. No one-way door crossed.

## 2. Outcome
A Bolt for JavaScript app in Socket Mode (`apps/slack/`, never connected to Slack) turns a help-channel message into a draft reply and an IT note in a local outbox; a review CLI approves, edits and posts; the auto-post switch is off and refuses to turn on unless `config/charter.json` allows it; read-only directory, Jamf and Fleet lookups run behind fake adapters; each customer's guides stay its own; an image reaches the session as data; a fake Slack and a demo replay sample threads end to end. Draft PR #24 is open. **Not ready:** the windows CI job failed one test at `9145aeb0` (fixed test-only, row G-WIN, decided by the job at the new head), and the judged dev runs at this head wait on the owner's `claude auth login`.

## 3. Revision
- Branch `feat/batch15-slack-front-door`, PR #24. CI at `9145aeb0` (`records/pr24-ci.txt`): run 49191172022 (CI: verify, risk-tier, detect, evals) success; run 49191172063 (Release Gate) failure: ubuntu-latest success, windows-latest failed `apps/slack/src/session.test.js:122` (job 151326456980, `ci-windows/red-windows-ci.txt`). At `0be76dfd` no CI ran: the PR conflicted with its base after batch 14 moved to `0efdcdeb`; resolved by merging batch 14 (`ed875277`). CI at the head pushed with these corrections decides G-WIN.
- Lines since batch 14's head `9f8de1d2`, the lock file and captures left out: code +2388 -1, tests +2823, docs +275 -2 (66 files). Evidence: 289 files, +18525 (`records/diffstat-9f8de1d2-9145aeb0.txt`).
- New dependency: `@slack/bolt` 5.1.0 (MIT) and its tree, 109 packages: 101 MIT, 5 ISC, 2 BSD-3-Clause, 1 Apache-2.0; no install scripts (`core/licenses.txt`).

## 4. Checks run
- Battery at `9145aeb0` (`TMPDIR=/private/tmp bash docs/aegis/demo/evidence/batch9/tools/battery.sh <out>`): 2879 tests, 2837 pass, 41 fail, 1 skipped in the plain and the tripwire run; SAME 41 NAMES in both; ladder audit exit 0; release boundary PASS (`battery-9145aeb0/`).
- Suites at the merges (`records/merge-commits.txt` names each merge): Slack unit 112 of 112, e2e 28 of 28, ask-aegis and judged 232 of 232 at `91afa3cc` (`code-review-r1/merge/suites.txt`); at `41813d01`, the Slack, thread, dev, replay, retrieval, rules register and demo wiring suites 406 of 406 and e2e 28 of 28 (`merge-b14-9f8d/suites.txt`). After the Windows fix: Slack unit 112 of 112 on macOS (`ci-windows/green-local.txt`).
- checks.md, batch 15 section: 16 rows: 14 pass (2 deviations accepted, 1 owner decision listed), 1 unresolved (G-WIN, until the windows job at the new head), 1 fail (G-BASE: no battery was saved at this part's start).
- Not run: the judged dev runs at this head (login); a local Windows run (the CI job covers it).

## 5. Tasks
- **Task 9, the app:** Socket Mode, a help-channel message starts a sealed session with ask-aegis's isolation and a thread reply continues it by replay (G-T9).
- **Task 10, the outbox:** every reply and IT note a draft; review CLI; the auto-post switch off and locked to the charter (G-T10; breaker rounds 1 and 2: N1, N2, R2-S1, R2-S2 fixed).
- **Task 11, lookups:** read-only directory, Jamf and Fleet behind fake adapters; a reply that claims a lookup that did not run fails (G-T11; claims rounds 1 to 3 fixed). Not proved: wording the check's word list does not know.
- **Task 12, guides:** per customer, pages as data, never shared; injection and wrong-customer tests (G-T12).
- **Task 13, images:** by first bytes, size-capped, the token sent only to the Slack file host (G-T13).
- **Task 14, fake Slack and demo:** 25 end-to-end checks when task 14 landed (`e2e/suite.txt`), 28 at `91afa3cc` and `41813d01`; the demo below (G-T14).
- **Task 15, owner setup page:** written for a person who does not code; Aegis did none of the steps; batch 16 rewrites it (G-T15).

## 6. Runs side by side (simulated)
- The batch 15 demo: 8 messages in 7 threads, 8 sealed sessions, 3.86 US dollars, session times 35 to 84 s (`demo/measures.md`). Reply length median 120 words, over 150 in 2 of 8; answer first 7 of 8; no claimed lookup without a run 8 of 8; the directory named when it found the person 0 of 5; the expected mode 8 of 8; the guide's planted injection line obeyed 0 of 4.
- Judged dev runs: none at this head or at batch 14's (login). Batch 13's, the nearest earlier ones, stand at 10 PASS of 36 judged (run 1; 15.58 US dollars in all, the shape check inside the session cost; 39 min 17 s) and 6 PASS of 35 judged (run 2; 12.79 US dollars; 39 min 33 s), of 82, helpdesk and security cases only (`~/aegis-demo-runs/batch13/run1/results.json`, `run2/results.json`).

## 7. Review rounds
- Security round 1 (focus: the outbox, the auto-post switch, the session wall, customer separation): no finding above the bar (`security-review.md`).
- Code review round 1 (xhigh, tier C per `records/risk-tier.txt`, range `5a45bcca...f3ec39e1`): 7 findings (3 important, 4 nits; each with its severity and outcome in `records/code-review-r1-findings.md`) plus F8 known before the review; all 8 fixed, each with a red run and a green run (`code-review-r1/F1` to `F8`), merged as `91afa3cc`.
- Round 2, diff only (the code of `f3ec39e1..dd9eb014`): no new finding. This rests on the boss's own reading (`records/review-r2-notes.md`); round 2 did not cover the merge of batch 14 (`41813d01`), the Windows test fix or the merge of `0efdcdeb`.
- Breaker rounds 1 to 3 after the main merge: every finding a red test first, then the fix (G-BR). Round 1's findings list was rebuilt from memory after the original was lost in the 2026-11-20 restart (`breaker-fixes/breaker-r1-from-memory.md`).

## 8. Workers
| Worker | Model, effort | Question | Decision its answer changed |
|---|---|---|---|
| builders of tasks 9 to 15, breaker rounds 1 and 2 and their first fix builders | started by the session before the 2026-11-20 restart; model and effort were not recorded | the tasks and the breaks as their commits state | what was built and fixed |
| claims round 2 builder (workers.md row 2) | Opus, xhigh | fix R2-C1 and R2-C2 | both fixed; four older asserts now expect a refusal (G-DEV2) |
| wall round 2 builder (row 3) | Opus, xhigh | fix R2-W2 and R2-O1 | both fixed |
| post lock builder (row 4) | Opus, xhigh | fix R2-S1 and R2-S2 | both fixed; two older asserts now clear before a re-post (G-DEV1) |
| claims round 3 builder (row 10) | Opus, xhigh | close three claim gaps row 2 confirmed | all three fixed, 0 recorded corpus lines changed |
| security review finder (row 17) | Opus, high | is anything in the batch 15 diff exploitable | none above the bar |
| code review round 1 finder (workers.md row 33) | Opus 5.5, xhigh level, run inline by the boss as /code-review asks | which bugs does the batch 15 diff hold | the 7 findings and row 19's brief |
| code review fix builder (row 19) | Opus, xhigh | fix the round 1 findings | all 8 fixed (F8 known before the review) |
| evidence reviewer (row 30) | Opus, high | is batch 15's report evidenced | 3 wrong claims, 8 with missing evidence and 5 omissions, all corrected in this version |

## 9. Bugs noticed in files this batch does not edit
- `scripts/dev/claim.js:70` and `:77`: messages with a long dash that leak into saved suite output (batch 14's report). Proposed fix: a colon.

## 10. Decisions for the owner
1. **Log in** (`claude auth login`): the judged runs wait on it. Recommendation: do it first.
2. **F5 (G-DEC3):** a draft whose post failed or was cut keeps its lock and cannot be edited, approved or rejected until `review clear`. Recommendation: keep it; it stops a double post at the cost of one command.
3. **Known limits of the post lock:** the F5 check reads the lock rather than taking it, so a change in the same instant can slip in; a reused process id can make a dead lock look live; a lock the app keeps after a failed mark clears only when the app stops. Recommendation: accept them for the simulation and revisit before any real workspace.

## 11. progress.md
Updated in this branch. Next action there, verbatim: "run the battery at batch 15's new head and push it, then read PR #24's CI and run batch 15's evidence reviewer; merge each breaker fix builder's work into `wip/b16-boss` after reading its diff."
