# Check run 2 (simulated: fake Slack, fake adapters, demo company)

Ten threads, the third and fourth of each lane, 25 turns, at `07662f4c` on 2026-12-19, after both fix rounds, breaker round 7's fixes and the fresh review's. It is a check on the fixes, no final measure: the two final runs come after the owner's weekly limit resets on 2026-12-22. The forecast was written first (`predictions-addendum.md`, sections 6 and 7).

| Of 25 turns | Run 1, same turns | Expected | Check run 2 |
|---|---|---|---|
| replies passing (a) to (g) | 4 | 23 | 24 |
| turns with a problem under "other" | 13 | not forecast | 0 |
| must items met | 37 of 82 | 56 of 82 | 52 of 82 |
| turns with every must item met | 2 | not forecast | 7 |
| must_not broken | 2 of 42 | 2 or fewer | 0 of 42 |
| words in a reply, median | 160 | 120 | 130 |
| median seconds to the first draft | 52 | 62 | 56 |
| 90th percentile, seconds | 72 | not forecast | 95 |
| threads passing everything | 0 of 10 | not forecast | 0 of 10 |
| cost, US dollars API-equivalent | 12.60 | not forecast | 12.37 |

The pre-flight held in 19 of 19 rows before the first case. Every turn has its send-back record and the six parts of its session's time.

**The one failure, th-security-04 turn 2.** "I also read Google's admin help page on compromised accounts and did not find it there whether anyone has signed in to these two." The check reads "accounts" as the asker's directory account, which that read did not find, and refuses the sentence. The check is wrong here; the odd wording is the reply's, and it comes from the words the send-back offers. It is one more case for owner decision 12.

**Something the fix rounds made worse.** The replies seldom name the company's own guide now, even where the thread expected that lookup: 7 of the 9 such turns here and 8 of 9 in check run 1 leave it out, where run 1 left it out in 2 of 28. The contract never asked for it (the guide search matches common words, so an excerpt is no proof that the guide fits), so check (d) passes. The runner's own row "turns naming every lookup that ran" counts the guide, which gives an excerpt in every turn, so it reads 3 of 25 here and 1 of 27 in check run 1; every other lookup that ran is named in all 52 turns. Both fix rounds are used, so nothing is changed for it before the final runs; it is owner decision 31.

**Must items short of the forecast (52, not 56).** The 30 missed are mostly one specific step or question a thread wanted (who else is affected, what the lights show, who owns the renewal), not a wrong statement. No rule was written for them: both fix rounds are used.

**Where the time goes** (the first run that measures it; medians over 25 turns, and each part's share of all session time):

| Part | Median, seconds | Share |
|---|---|---|
| writing the first answer | 29.0 | 47% |
| send-backs | 17.9 | 26% |
| deciding what to read or look up | 9.4 | 19% |
| end: from the last answer until the command line tool closes | 3.6 | 6% |
| tools (reads, lookups, pages) | 0.6 | 1% |
| start | 0.2 | under 1% |

**Send-backs.** 8 turns went out at once, 13 after one send-back, 4 after two. Of the 21 send-backs, 9 named only faults of the desk answer (its length, its slots, its closing block), which nobody in Slack reads, 6 only faults of the reply or the IT note, 6 both. Seven turns were sent back for the desk answer alone, at 14 to 33 seconds each. No check is removed for speed; this is listed for the owner.

Files: `results.jsonl.txt` (every turn), `summary.json.txt`, `report.md.txt`, `run.json.txt`, `preflight.json.txt`, masked as the other runs are.
