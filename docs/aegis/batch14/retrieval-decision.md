# Retrieval experiment: decision (batch 14, task 6)

Status on 2026-12-13: **decision: none yet. Today's search stays.** Nothing is integrated.

## Why none yet

The rule (scripts/eval/retrieval/README.md) needs two runs per candidate over the same cases, and a candidate wins only when its mean right-file rate beats today's by more than the larger run-to-run spread. compare.js now refuses to decide when the runs counted different cases (batch 14 code review round 1, F2).

What exists is run 1, part 1 only (`docs/aegis/demo/evidence/batch14/task6/decision/compare-run1.txt`, from `~/aegis-demo-runs/batch14/<candidate>-1`):

| Candidate | Cases counted | Right file | Any expected file | Median cost (US dollars, API-equivalent) | Total cost |
|---|---|---|---|---|---|
| today | 48 of 82 | 13 of 45 (28.9%) | 13 of 48 | 0.2456 | 15.64 |
| keyword-index | 40 of 82 | 35 of 37 (94.6%) | 35 of 40 | 0.5692 | 22.19 |
| lane-router | 48 of 82 | 34 of 45 (75.6%) | 38 of 48 | 0.4128 | 19.72 |

The three runs counted different cases (48, 40 and 48 of 82). The rest stopped on the usage limit, and the part 2 reruns stopped on the expired CLI login (every case ERROR "Failed to authenticate", 0 dollars spent, kept under `-part2-autherror-20261213`). Run 2 has not started. The predictions were written before any candidate ran (`docs/aegis/batch14/retrieval-predictions.md`).

## One session read a file outside its copy

SEC04, candidate `today` (run 1 part 1, started from the worktree `b14-runner`): the session read `.claude/commands/gws-account-containment.md` by its full path in the main checkout, not in its own copy. It is counted as a read outside the copy and never as the right file opened (`run.js` compares paths inside the copy only, so it scored no match). That runbook is not one of SEC04's expected files either: the evaluator's primary file is `oauth-app-review.md`, and it also accepts `gws-security-posture.md` and `phishing-bec.md`.

| `today`, run 1 part 1 | Right file | Any expected file |
|---|---|---|
| the read counted as outside the copy (the rule) | 13 of 45 (28.9%) | 13 of 48 (27.1%) |
| had it been counted as the right file | 14 of 45 (31.1%) | 14 of 48 (29.2%) |
| SEC04 left out | 13 of 44 (29.5%) | 13 of 47 (27.7%) |

No session of keyword-index (40 cases) or lane-router (48 cases) read outside its copy. The order of the three candidates is the same in every row. The wall denies the main checkout's grading files, not its runbooks, so the next runs can hold such a read too: `results.json` lists each one under `outside_reads`, and none can match.

## What the partial numbers suggest, and why they do not decide

- Both candidates open a right file far more often than today's search on the cases they counted, and cost about 1.7 to 2.3 times as much per case. That matches the predictions in direction. keyword-index beats the predicted 35 to 55 percent, and today's 28.9 percent beats the predicted 10 to 20 percent.
- The case sets differ, so a candidate's rate may come from easier cases. Opening a file is all this measures: whether the answers get better is for the dev runs at the batch's head.

## What would decide it, and what would reverse it

- Decides: part 2 of run 1 and all of run 2 for the three candidates over the same 82 cases, then compare.js on all six results.json files.
- A candidate is integrated only if it beats today by more than the larger spread. If both do, the higher mean wins; ties go to the cheaper median cost, then to fewer files added.
- What would reverse a win for either candidate: its spread wider than its lead, or its misses concentrated in one lane, so that lane routes worse than today.

## Senior specialist

Not consulted yet. The Fable specialist is at its usage limit until 2026-12-15 11:00 Pacific. The question goes to it, or to an Opus worker at high, once there is a full comparison to put to it.
