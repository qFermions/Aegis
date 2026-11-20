# CR1-12: stdout sizes with and without --include-partial-messages

The judged runner asks the CLI for its per-call usage events (`--include-partial-messages`) for the cost split; `runChild` kills a child whose stdout passes `MAX_OUTPUT_BYTES` (32 MiB, 33,554,432 bytes).

| session | per-call events | stdout bytes | lines | stream_event lines | num_turns | output tokens | cost (US dollars) |
|---|---|---|---|---|---|---|---|
| judged-shaped probe, invented 504 ticket (`cr1-12-stream-on.txt`) | on | 163,651 | 436 | 417 | 1 | not printed | 0.2265 |
| the same ticket (`cr1-12-stream-off.txt`) | off | 30,090 | 16 | 0 | 1 | not printed | 0.0804 |
| the longest real session of this task: the desk's T6, round 1 (`task1/real-sessions.md`) | off | 183,921 | | | 9 | 3,778 | 0.4243 |
| the desk's T6, round 2 | off | 115,092 | | | 5 | 3,046 | 0.2294 |

Both probe sessions made one send. The events added about 133 KB over 417 lines, about 320 bytes per streamed delta. A case at the judged runner's 24-turn cap writing 30 times the output of the longest session above would add a few MB of deltas: far below 32 MiB. Decision: nothing changes; the record keeps `extra_cost_usd` from the split.

Not measured: a real 24-turn judged case with the flag on (none was run here; the dev run after the merge will show its sizes if the runner records them).
