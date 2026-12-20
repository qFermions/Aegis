# Retrieval experiment: the frozen evaluator (batch 14, task 6)

How does a session find the right file among four lane modules and 133 runbooks? This folder measures it. The evaluator
below was frozen (committed) before any candidate existed, and no candidate may edit it.

## evaluator.jsonl

One line per dev case of `scripts/eval/judged/dev-cases.jsonl` (82 lines, in that order):

- `primary`: the files a senior engineer would open first for that ticket. A session that reads any one of them opened
  the right file.
- `also`: files a senior engineer would open next. Reported, never scored.
- `why`: the reason, in at most 20 words. `by`: who wrote the line. `change`: present when the boss changed the scout's
  line, with the reason.

Written by a scout (opus, medium, read-only) from each case's ticket, evidence and expected items and from the knowledge
index (the four `knowledge/<lane>/README.md` files, the runbooks in `.claude/commands/` by name and first lines), with no
session output in front of it. Checked by the boss: every path exists (a script refused the file otherwise); the picks
the scout marked unsure were reread against the runbooks' descriptions; three lines were changed (DEV06, NET02, INF09,
each with its `change`). `docs/aegis/answer-format.md`, `CLAUDE.md` and `docs/aegis/operator-context.md` are never
primary, since every session already has them and they cannot tell methods apart.

Three cases have no primary file (DEV06, DEV21, DEV22: a ticket with nothing to go on, answered by the one question
the answer format sets). They are left out of the right-file measure.

## Measures (fixed before any candidate ran)

Per candidate and per run, over the same cases:

- **Right-file-opened rate**: cases where the session's `Read` calls include at least one `primary` path, over the cases
  with a non-empty `primary` list that ran (denominator 79 when every case runs). Paths are compared relative to the
  repository root; a read of the same file through another form of the path counts.
- **Any-expected rate**: the same with `primary` and `also` together. Reported, not used to choose.
- **Turns** (`num_turns`), **latency** (`duration_ms`) and **API-equivalent cost** (`total_cost_usd`) per case: median and
  total, over the cases that ran (the denominator is printed).
- **Run-to-run spread**: the difference between a candidate's two runs on the right-file rate.

## Decision rule (fixed before any candidate ran)

Each candidate runs twice on the same cases with the same model. A candidate beats today's search only if its mean
right-file rate over its two runs is higher than today's mean by more than the larger run-to-run spread of the two.
If no candidate does, today's search stays and the decision file says so. Ties on the rate go to the cheaper median
cost, then to the smaller change. The losing case and the condition that would reverse the choice are written in
`docs/aegis/batch14/retrieval-decision.md`.

## Pre-flight (batch 16)

With `--execute`, one small sealed session (`scripts/eval/judged/preflight.js`) comes before the first case of a run: Grep
must find a known string under `knowledge/`, a runbook must open, and an invented denied file must be refused under each
spelling. A miss stops the run before any case (exit 1); every row is in `preflight.json` in the results folder.
