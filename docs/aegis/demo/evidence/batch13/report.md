# Batch 13 report: answer shape, honest checkers, networking lookups

Every run number here (dev runs, real sessions, probes) is simulated: sealed sessions over invented tickets or the dev cases, scored by the judged evaluator. Nothing reached a real system. The battery, CI and line counts measure the repository itself.

## 1. Actions outside the working copy
- Push (allowed by the run charter): `feat/batch13-answer-shape` at `aeec0afa`, `9c7f4efa`, `81e197a3` and `a11fe56c`, each after a battery there; `df6b73e9`, the commit part 2 of both dev runs ran from, as `backup/b13-runs` (2026-12-18, at the owner's request); backups of the run's 13 branches pushed as `backup/<name>` at adoption (`docs/aegis/demo/evidence/batch16/backups/pushes.txt`). The records commits after `9c7f4efa`, this report among them, go out after a battery at their own head.
- Draft pull request #22 (allowed by the run charter), base `main` (`records/pr22.json`).
- Model sessions (`claude -p` on the owner's subscription; API-equivalent cost as the CLI reported; simulated), each group in `records/model-sessions.md`: task 1, 19 sessions, about 3.06 US dollars; task 3, 62 sessions, 15.50; code review checks, 10 sessions, 1.51; dev run 1, 15.58 in all; dev run 2, 12.79 in all; an earlier dev run 1 stopped at the 2026-11-20 restart (22 cases answered, cost not recorded: its folder was lost); the breaker's one real session and the part 2 attempts of 2026-12-13 at 0 dollars (usage limit; expired login); part 2 of both runs on 2026-12-18, 18.04 and 15.90. Known total about 82.38.
- The run worktree `b13-runs` was re-pinned on 2026-12-13 to `df6b73e9`, a detached commit in no pull request (section 6).
- Installs: none. No dependency change. No one-way door crossed.

## 2. Outcome
A Stop hook runs a deterministic shape check on every finished answer and sends a faulty one back to the same session at most twice; the checkers count claims against the tool server's audit; two general lookup rules reached the networking lane first, then the others. Draft PR #22 has CI green at `9c7f4efa` on ubuntu and windows (`records/pr22-ci.txt`). **Measured over all 82 dev cases (simulated):** 19 and 15 PASS against batch 12d's 8; must items met 77.1 and 76.2 percent against 69.6; no Fix card over 150 words against 9. **The networking lane task 3 aimed at did not gain passes:** 2 and 2 of 15 against 4, although its sessions made 26 and 20 lookups against 2 (section 6).

## 3. Revision
- Branch `feat/batch13-answer-shape`, code head `9c7f4efa`, PR #22. CI at `9c7f4efa` (`records/pr22-ci.txt`): run 49183411988 (CI: verify, risk-tier, detect, evals) success; run 49183412101 (Release Gate) success on ubuntu-latest and windows-latest. At `aeec0afa` the windows job failed one test (run 49180388682, E-WIN).
- Lines from `main` (`16bc70f6`) to `9c7f4efa`, captures left out: 101 files, +4031 -240. Evidence: 626 files, +81093 (`records/diffstat-16bc70f6-9c7f4efa.txt`).
- The commits after `9c7f4efa` hold records only: the battery record, progress, checks rows, this report and its records, the worker log.

## 4. Checks run
- Battery at `9c7f4efa`: 2721 tests, 41 fail, SAME 41 NAMES in the plain and the tripwire run; ladder audit exit 0; the release boundary blocks only on the untracked `.codex/`, which this run leaves alone (`battery-9c7f4efa/`).
- Baseline: recorded before any change (E-B1, `baseline/`) and again at the resumed start `7ef2bd62` (E-RB).
- checks.md, batch 13 section: 40 rows, 39 pass, 1 unresolved (E-DEV).

## 5. Tasks
- **Task 1, the shape check:** catches the four faults, sends back at most twice, names the fault after two sends, in every entry point (E-T1a to E-T1f).
- **Task 2, honest checkers:** a negated run is no claim; claims are counted against the tool server's audit; an SSH remote is not a person's address (E-T2a to E-T2d).
- **Task 3, lookup rules:** two general rules, each with an example from no ticket, networking first (E-T3a to E-T3c).
- **Task 4, missed must items:** grouped by kind; a kind becomes a rule only with three or more cases (E-T4a, E-T4b).
- **Task 5, reporting:** must-item rate and within-one counts beside pass, with the spread per lane (E-T5a, E-T5b).
- **Task 6:** the typed host cap, the environment table moved out of CLAUDE.md, the ladder audit rows, six bugs (E-T6a to E-T6f).

## 6. Dev runs side by side (simulated)
Predictions, written 2026-11-19 before any dev run (`progress.md` as committed in `0543a60c`, saved as `records/predictions-at-0543a60c.txt`): about 22 PASS of 82 in each run, from batch 12d's 8 of 82; must-item met rate from 69.6 percent to about 78; about 20 cases within one missed item. The hypothesis line, written earlier that day before the first edit (`251acd98`), said roughly 20 of 82; the 22 came after the three merges.

| run | PASS of judged | judged of 82 | must items met | within one | cost in all, US dollars | time |
|---|---|---|---|---|---|---|
| batch 12d (the previous part) | 8 of 82 | 82 | 69.6% | 18 (24 by the looser reading) | 23.20 | 66 min over two parts (39 min 48 s, 26 min 12 s) |
| batch 13 run 1 | 19 of 82 | 82 | 337 of 437 (77.1%) | 18 (22) | 33.62 over two parts: 15.58 and 18.04 | 85 min 56 s over two parts (39 min 17 s, 46 min 39 s) |
| batch 13 run 2 | 15 of 82 | 82 | 333 of 437 (76.2%) | 21 (26) | 28.69 over two parts: 12.79 and 15.90 | 86 min 5 s over two parts (39 min 33 s, 46 min 32 s) |

Sources: batch 12d `judged-dev-run/summary.md:15` and the `parts` of its `results.json`, checks.md E-T5a for its within-one count; batch 13 `runs-joined/run1/results.json` and `runs-joined/run2/results.json`, each part 1 (2026-11-20) joined with part 2 (2026-12-18) by `tools/merge-run.js`, and `runs-joined/side-by-side.md` (per lane and per mode, every verdict scored again with the checks at `81e197a3`). Part 1 stopped on a usage limit after 36 and 35 cases; part 2 ran the other 46 and 47, each once, none cut. The two runs' parts ran at the same time on one machine, so the times are not a speed measure.

Against the predictions: PASS 19 and 15, predicted about 22 (the earlier hypothesis line: roughly 20); must items 77.1 and 76.2 percent, predicted about 78; within one missed item 18 and 21, predicted about 20. The runs differ by 4 passes, and 22 of the 82 cases changed verdict between them, so a difference of a few passes between two versions is noise at this size.

| lane | batch 12d | run 1 | run 2 | must items met, 12d / run 1 / run 2 |
|---|---|---|---|---|
| helpdesk | 0 of 17 | 6 | 4 | 67.9 / 83.3 / 83.3% |
| infrastructure | 1 of 14 | 5 | 4 | 75.6 / 84.6 / 83.3% |
| security | 2 of 19 | 4 | 2 | 68.2 / 73.8 / 71.0% |
| software engineering | 0 of 15 | 2 | 3 | 64.6 / 67.1 / 74.7% |
| networking | 4 of 15 | 2 | 2 | 70.1 / 75.9 / 70.1% |
| other | 1 of 2 | 0 | 0 | in `runs-joined/side-by-side.md` |

Decision, the run worktree: part 1 of both runs ran from the main checkout at code equal to `1b3164fb`. Part 2 runs from the linked worktree `b13-runs`, re-pinned to `df6b73e9`: `24f1b4c3`, whose `scripts/` equals `1b3164fb`, plus only wall round 3's linked-worktree rule block (`scripts/eval/judged/backends.js`, +36 -3). Without that block a session started from a linked worktree could read the main checkout's grading files (wall round 3's finding). With it, part 2's sessions carry a longer deny list than part 1's; prompts, checks and answer code are the same. At the pin the judged suites ran 228 of 229, the one failure the old pinned deny-list test seeing only added rules (`wall-r3/runs-pin/probe.txt`).

## 7. Review rounds
- Security review: no issues in `16bc70f6...316946ef` (E-SEC). A second one on 2026-12-19 read the rest, `316946ef..9c7f4efa` (the breaker and code review fixes, the R2 wall fixes, wall round 3): no finding; nine items below its bar, each closed in `security-review-2.md` (E-SEC2). Wall round 3 had no code review either (E-W3).
- Breaker round 1 at `11c015de`: eight findings, two blocking, all fixed with a red test first. Breaker round 2 at `4cd7194f`: F4 and F8 leaked in part and the new mode fault made false sends; four fixes, each with a red test. No third round ran on those four fixes (E-BRK).
- Batch 15's breaker round 2 found three holes in this batch's wall (R2-W1, R2-W1b, R2-O2), all fixed here with red tests first (E-R2). Wall round 3, a session started from a linked worktree (batch 14's code review F3), fixed and merged as `9c7f4efa` (E-W3).
- Code review round 1 (xhigh, tier C): 12 findings (E-CR1); round 2: 12 (E-CR2); round 3, the one extra round the owner allowed: 13, all fixed (E-CR3).
- The windows CI job at `aeec0afa` failed one test; fixed in `133e77ff`; the windows job passed at `9c7f4efa` (E-WIN).

## 8. Workers
| Worker | Model, effort | Question | Decision its answer changed |
|---|---|---|---|
| builders of tasks 1 to 6, code review rounds 1 and 2 | started before this run's adoption; model and effort not recorded (the reviews ran at xhigh, `code-review.md:3`) | each task; the bugs in each round's diff | what was built; 24 findings fixed |
| security review finder | Opus, high (`security-review.md:3`) | any vulnerability in `16bc70f6...316946ef` | none found, nothing changed |
| security review finder, second range | Opus, high (`security-review-2.md`) | any vulnerability in `316946ef..9c7f4efa` | none found; this run's staged case files moved under the denied runs folder |
| breaker, rounds 1 and 2 | Opus, high (`breaker.md:3`) | the smallest answer that breaks the shape check, or makes it loop or hang | 8 findings, then 4 fixes |
| code review round 3 | the Opus 5.5 boss of 2026-11-20, xhigh (`code-review.md:74`) | the bugs in the commits no review had read | 13 findings |
| round 3 fix builder | Opus, xhigh (`code-review.md:92`) | fix the 13 findings | all fixed, merged as `1b3164fb` |
| boss of this run | Opus 5.5, max (`progress.md:1`) | adopt, merge, review and report batches 13 to 16 | the merges, the re-pin, this report |
| wall builder (workers.md row 1) | Opus, xhigh | fix R2-W1, R2-O2, then R2-W1b | all fixed with red tests first |
| wall round 3 builder (row 15) | Opus, xhigh | is the main checkout's grading material denied to a session from a linked worktree | fixed (`9c7f4efa`) |
| evidence reviewer (row 31) | Opus, high | is batch 13's report evidenced | 13 claims corrected and 7 omissions filled in this version |

## 9. Bugs noticed in files this batch does not edit
- `scripts/intake/intake.js:191` (`redactEmails`, through tier-guard's `replaceEmails`) does not mask an address with a bracketed local part or domain (`breaker-r2-fixes/fixes.md:90-91`; workers.md row 1). Proposed fix: mask the address before the bracket split.
- `scripts/ask-aegis.js` (`BRACKETED_ADDRESS`), a file this batch does edit, older than the second review's range: `name@example[dot]com` is not masked, since the domain holds no literal dot. Proposed fix: read a bracketed `dot` as a dot.

## 10. Decisions for the owner
1. **The networking lane:** it looks things up now and passes no more often (2 and 2 of 15 against 4). Recommendation: group its missed must items by cause in a later batch before adding any rule; with 15 cases and 2 runs, 2 against 4 may be noise.
2. **Whether the batch 13 PR can go ready:** both runs now cover all 82 cases. Recommendation: yes, once you have read it; it beats batch 12d overall and loses only on networking passes.
3. **Part 2 ran under a longer deny list than part 1** (section 6). Recommendation: accept it; without the block the run worktree's sessions could read the grading files.

## 11. progress.md
Rewritten with this report (hypothesis lines kept). Next action there, verbatim: "push batch 13 after the battery at its head, merge it into batch 14 and batch 14 into batch 15, each pushed after its own battery; merge the wall and claims fix builders' work into `wip/b16-boss` after reading each diff, then breaker round 2 on batch 16."
