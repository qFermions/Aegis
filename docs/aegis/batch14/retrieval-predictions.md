# Retrieval experiment: predictions (batch 14, task 6)

Written 2026-11-20 by the boss, after the evaluator was frozen (`2ce5e66a`), while the three candidate builders had just started and before any candidate was committed or ran.

## A prior from runs already saved (no new session)

The frozen evaluator applied to the first-turn `Read` calls of two saved judged runs (`sut.tool_calls`), by a scratch
script outside the repository:

- batch 12d's dev run (82 cases, the head of batch 12d): right file 9 of 79; 62 of 82 sessions read no file at all;
  per lane DEV 8/21, SEC 1/14, NET 0/15, INF 0/14, SWE 0/15.
- batch 13's stopped dev run 1, part 1 (22 cases at `481fc7b7`): right file 7 of 19; 11 of 22 read no file.

So today's search mostly does not happen: most sessions answer from the instruction file and the model's own
knowledge, and the lane modules are almost never opened.

## Predictions (each candidate twice on the 82 dev cases, first turn only, no judge)

- `today`: right file 10 to 20 percent (8 to 16 of 79), most of it helpdesk; at least half the sessions read no file.
- `keyword-index` (told to read `knowledge/INDEX.md` first): most sessions read the index (it is one instruction);
  right file 35 to 55 percent; median turns up by 1 or 2; cost per case up by 10 to 30 percent.
- `lane-router` (the files named above the ticket): right file 45 to 70 percent, the highest of the three, since the
  session is handed the paths; cost per case up by 10 to 30 percent; its misses are tickets that read as another lane
  (a Slack outage, a security smell inside a helpdesk request).
- Run-to-run spread: 3 to 6 cases (4 to 8 points) per candidate.
- If these hold, `lane-router` beats `today` by far more than the spread and is integrated; `keyword-index` is second.

What would make these wrong: sessions that ignore a line above the ticket; a router that misroutes the helpdesk tickets
(21 of the 79); a judge-free measure that rewards opening a file without using it (opening is all this measures; the
dev runs at the batch's head measure the answers).
