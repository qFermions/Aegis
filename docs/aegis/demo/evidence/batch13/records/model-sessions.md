# Batch 13: every model session, with its cost

All simulated: sealed `claude -p` sessions on invented tickets or the 82 dev cases, on the owner's subscription. Costs are the API-equivalent figures the CLI reported, in US dollars. Gathered by the boss on 2026-12-13 from the files named, after the batch 13 evidence reviewer found the report's list incomplete.

| Group | Sessions | Cost | Source |
|---|---|---|---|
| Task 1, the shape check on real sessions | 19 | about 3.06 | `task1/real-sessions.md` (checks.md E-T1e) |
| Task 3, the lookup rules on invented tickets | 62 | 15.50 | `task3/before-report.md`, `after-report.md`, `after2-report.md`, `after3-report.md` (E-T3c) |
| Code review round 1 checks: real sessions | 4 | 0.75 | `code-review-1/final/real-sessions.txt` |
| Code review round 1: CR1-12 stream size, on and off | 2 | 0.31 | `code-review-1/cr1-12-stream-on.txt`, `cr1-12-stream-off.txt` |
| Code review round 1: CR1-6 turn probes | 2 | 0.02 | `code-review-1/cr1-6-turns-probe-1.txt`, `-2.txt` |
| Code review round 2 checks: ask-aegis | 2 | 0.43 | `code-review-2/final/real-ask-aegis.txt` |
| Breaker round 2: the one real session on the CLI's continuation limit | 1 | 0 (refused by the usage limit) | `breaker.md:24` |
| Dev run 1, stopped at the 2026-11-20 restart (run `20261120T064141Z-ecabbd8e`) | 22 answered | not recorded: its folder under the temporary directory was lost in the restart | `code-review-3/verdict-changes-run1-part1.txt:2-3` |
| Dev run 1 (run1) | 36 judged of 82 | 15.58: session 12.99 (the shape check sends, 1.24, are inside it), judge 2.59 | `~/aegis-demo-runs/batch13/run1/results.json` (`spent_usd`), `report.md` |
| Dev run 2 (run2) | 35 judged of 82 | 12.79: session 10.22 (1.21 inside it), judge 2.57 | `~/aegis-demo-runs/batch13/run2/results.json`, `report.md` |
| Part 2 of both runs, 2026-12-13 | 0 answered | 0 (the expired login) | `~/aegis-demo-runs/batch13/run1-part2-autherror-20261213/report.md`, `run2-part2-autherror-20261213/report.md` |
| Part 2 of run 1, 2026-12-18 (run `20261219T043631Z-2d26b201`) | 46 judged | 18.04 | `~/aegis-demo-runs/batch13/run1-part2/results.json` (`spent_usd`) |
| Part 2 of run 2, 2026-12-18 (run `20261219T043632Z-13c9e53d`) | 47 judged | 15.90 | `~/aegis-demo-runs/batch13/run2-part2/results.json` |

Known total: about 82.38 US dollars, without the stopped run's cost.

In dev run 1, 45 cases were refused at their first turn by the usage limit (median 1.1 s, 0 dollars each) and SEC13 was cut after 6 turns (0.41 dollars). In dev run 2, 46 were refused at their first turn (median 1.1 s) and SEC12 was answered (0.07 dollars) but its judge failed. Read from each case's `sut` record in the two `results.json` files.
