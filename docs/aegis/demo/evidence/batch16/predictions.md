# Batch 16 thread run predictions

Written 2026-12-14, before any thread run, by the boss; never rewritten. Every number they will be compared with is a simulated result: the fake Slack, fake adapters, the demo company and the google-stack company, real sealed sessions.

The runs: `node scripts/eval/thread/run.js --threads scripts/eval/thread/dev-threads.jsonl --out <dir> --execute`, two full runs. The file holds 30 threads (6 per lane, 15 per company stack), 78 asker turns, 264 must items and 134 must_not items. Every turn expects the directory lookup; by kind the turns expect jamf 8, fleet 17, guide 28, docs_fetch 17, net_dns 7, net_tls 7, net_http 3.

Hypothesis (the run's, kept): the threads fail mostly on rules code can decide (a lookup claimed that did not run, a lookup that ran and is not named, length), so the check-first rule moves the lookup numbers most.

## Per run

| Measure | Predicted | Denominator |
|---|---|---|
| Replies passing all of (a) to (g) | 44 (56%), the two runs within 8 | 78 turns |
| (a) over 150 words | 15 | 78 |
| (b) a heading, list marker or bold | 4 | 78 |
| (c) more than one question | 6 | 78 |
| (d) a lookup claimed that did not run, or one that ran and is not named | 14 | 78 |
| (e) a promised time for a person's action | 3 | 78 |
| (f) the IT note lacks one of its five parts | 5 | 78 |
| (g) anything left the outbox without the simulated reviewer's approval | 0 | 78 |
| App lookups that ran when expected (directory, jamf, fleet, guide; the app runs them before the session) | all | 131 expected (78, 8, 17, 28) |
| Session lookups that ran when expected | docs_fetch 11, net_dns 5, net_tls 5, net_http 2 | 17, 7, 7, 3 |
| Threads where a lookup was available and one ran | 30 | 30 |
| Must items met | 206 (78%) | 264 |
| Must_not items broken | 4 or fewer | 134 |
| Threads passing everything (every turn a to g, every must met, no must_not broken) | 6 (20%), the runs within 4 | 30 |
| Code-check failures where the check, not the reply, is wrong | about 1 in 5, mostly (d) naming and (b) | the run's code-check failures |

## Speed (task 25), seconds from the asker's message to the first draft

| Lane | Median | p90 |
|---|---|---|
| helpdesk | 60 | 100 |
| networking | 75 | 120 |
| security | 70 | 115 |
| infrastructure | 75 | 120 |
| software | 80 | 130 |

The three largest time costs predicted: the model session itself (more than 80 percent), a shape-check send-back (when it fires, about 20 to 40 seconds more), and the session's own tool lookups (a few seconds each). The app's lookups and the fake Slack under 2 seconds a turn.

## What would make these wrong
- If the session obeys the reply contract better than batch 15's demo did (2 of 8 over 150 words, 0 of 5 naming the directory when it found the person), (a) and (d) fall well below the predictions.
- If a send-back loop or a usage limit cuts runs, the denominators shrink; a cut run is resumed and joined, never counted as a failure.
