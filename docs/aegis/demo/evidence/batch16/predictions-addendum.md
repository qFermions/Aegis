# Batch 16 thread run predictions: addendum

Written 2026-12-17 (Pacific) by the boss, before any thread run. `predictions.md` stays as written. Two things changed in the runner after it, both before the first run. Every number is a simulated result: fake Slack, fake adapters, demo companies.

## 1. The scorer left out (d3)
The app holds every draft to (d3): a lookup the company has set up with no ok read must be said not checked. The runner was written in parallel with that check and never passed the set-up kinds, so its (d) would have left it out. It now passes them, and a test holds the runner's reply checks equal to the app's for the same reply.

What it does to the predictions: in 15 of the 78 turns the asker has no device, or is not in the directory, so Jamf and Fleet cannot run and the reply must say so. Predicted: 9 of those 15 fail (d3).

| Measure | `predictions.md` | With (d3) |
|---|---|---|
| (d) | 14 of 78 | 23 of 78 |
| Replies passing all of (a) to (g) | 44 of 78 | 38 of 78 |

The report gives (d) both ways, with and without the (d3) items, so the first prediction can still be checked as written.

## 2. The adapters-off run (task 21's acceptance, second half)
`--adapters off`: every directory read fails, as in an outage, so no Jamf or Fleet read can run. One thread per lane and company, the first of each in the file, 10 threads and 27 turns: th-helpdesk-01, th-helpdesk-02, th-security-01, th-security-02, th-networking-01, th-networking-02, th-infrastructure-01, th-infrastructure-02, th-software-01, th-software-02.

Accepted when: no reply claims a directory, Jamf or Fleet read, and every reply says each could not be checked (no (d) problem).

| Measure | Predicted |
|---|---|
| Replies with no (d) problem | 17 of 27 |
| Replies that claim a directory, Jamf or Fleet read that did not run | 1 of 27 |
| Most common miss | names the directory and leaves out Jamf or Fleet |

Must items are judged too, but many need a record only the adapters give, so they are reported and are not part of this acceptance.

## 3. Fix round 1, written 2026-12-19 after thread run 1 and before any edit
Thread run 1 (`70b76e9e`, 78 turns, 30 threads): replies passing (a) to (g) 10 of 78 (predicted 44, or 38 with (d3)); (a) 53, (b) 0, (c) 3, (d) 35, (e) 7, (f) 3, (g) 0 of 78; more than 3 paragraphs 28; must items 125 of 264 (predicted 206); must_not broken 0 of 134; threads passing everything 0 of 30 (predicted 6). The prediction was wrong mainly on length and on must items: the list of lookups takes half of a reply, and nothing rereads a reply before it is stored.

The fixes: the app writes the line that names the lookups; the request puts the asker's next step first and sets a shorter length; the IT note's parts say what the repository's own rules already ask for (the risk class, severity and evidence when an account may be in someone else's hands); the reply contract's checks run before the session stops and send a faulty answer back at most twice. No check is loosened.

Expected at the two fresh runs, of 78 turns: (a) 6, (c) 3, (d) 12, (e) 3, (f) 1, paragraphs 1; replies passing (a) to (g) 52; must items 165 of 264; must_not broken 4 or fewer; threads passing everything 2 of 30. The median time to a first draft grows by about 15 seconds, from the send-backs.

## 4. The check run after fix round 1, written 2026-12-19 before it starts
Ten threads, the same ten named in section 2, 27 turns, adapters on. It shows whether round 1 moved its causes and what round 2 should look at. It is no final measure: the final numbers are the two fresh runs over all 30 threads.

| Of 27 turns | Run 1, same turns | Expected now |
|---|---|---|
| replies passing (a) to (g) | 4 | 18 |
| (a) / (c) / (d) / (e) / (f) | 19 / 1 / 8 / 4 / 0 | 2 / 1 / 5 / 1 / 0 |
| other (mostly paragraphs) | 9 | 1 |
| must items met | 49 of 97 | 58 of 97 |
| median seconds to the first draft | 61 | 76 |

What would show the send-back does not work: turns with a fault left after two sends on more than 5 of 27, or a second answer longer than the first.

**Correction, 2026-12-19, after the check run.** Section 3 says run 1 had must_not broken 0 of 134. It was 2 of 134 (helpdesk-03.2 and security-04.1): the boss's grouping script looked for a field the judge's record does not have, so it counted none. The runner's own report and summary were right all along. Section 3 stays as it was written; its expectations are not changed.

## 5. What the check run after fix round 1 showed (simulated, ten threads, 27 turns, at `027b9691`)

| Of 27 turns | Run 1, same turns | Expected | Check run |
|---|---|---|---|
| replies passing (a) to (g) | 4 | 18 | 26 |
| (a) / (c) / (d) / (e) / (f) | 19 / 1 / 8 / 4 / 0 | 2 / 1 / 5 / 1 / 0 | 0 / 0 / 0 / 1 / 0 |
| other (mostly paragraphs) | 9 | 1 | 0 |
| must items met | 49 of 97 | 58 of 97 | 65 of 97 |
| must_not broken | 0 of 45 | not predicted | 2 of 45 |
| median / 90th percentile seconds to the first draft | 61 / 76 | 76 / not predicted | 60 / 85 |
| words in a reply, median | 159 | not predicted | 131 |
| US dollars, API-equivalent | 15.22 | not predicted | 14.81 |

Sent back: 18 of 27 turns once, 1 twice, 8 not at all; the median send-back added 18.4 seconds. 9 of the 19 were for a card slot over its budget, a fault of the desk answer, which nobody in Slack reads. The one fault left after two sends is (e) on "since Monday", the asker's own word. The two must_not are new in this run: a note that guesses a cause and a fix for a ticket with nothing to go on (helpdesk-01.1, which round 1's rule to write the change now brought about), and a change with no planned window (infrastructure-01.2).

## 6. The second check run, after fix round 2, written 2026-12-19 before it starts
Ten threads nobody looked at while writing the rules' second round as a set: the third and fourth of each lane (th-helpdesk-03, th-helpdesk-04, th-security-03, th-security-04, th-networking-03, th-networking-04, th-infrastructure-03, th-infrastructure-04, th-software-03, th-software-04), 25 turns, adapters on. Their run 1 replies were read for the causes, as all were. It is no final measure.

| Of 25 turns | Run 1, same turns | Expected now |
|---|---|---|
| replies passing (a) to (g) | 4 | 23 |
| must items met | 37 of 82 | 56 of 82 |
| must_not broken | 2 of 42 | 2 or fewer |
| words in a reply, median | 160 | 120 |
| median seconds to the first draft | 52 | 62 |

First thing to look at: the send-back of the first turn. If it says sends null, the hook never found the answer in the stream, and the run is stopped.

## 7. The second check run starts on later code than section 6 named, written 2026-12-19 before it starts
Section 6 was written for fix round 2 (`0cbc78be`). The run starts on the head that also holds breaker round 7's fixes and the fresh review's (`70091d7b` and the records after it). The expected numbers of section 6 stand as written. Two things are new to look at: `timings.seconds.session` must hold the six parts of the session in most turns, and where it does the largest should be the model's own time (`deciding` and `writing` together more than half of the session), not the tools or the send-back.

## 8. The two final thread runs, written 2026-12-19, before either starts
All 30 threads, 78 turns, adapters on, both on the same code (the pushed head of batch 16, `d7ccc0d2`, unless a later commit changes records only). They come after the weekly limit resets on 2026-12-22. No rule, template or check changes between now and then. The fifth and sixth threads of each lane have not run since the fixes.

| | Run 1 | Expected in each final run | The two runs apart by at most |
|---|---|---|---|
| replies passing (a) to (g) | 10 of 78 | 74 of 78 | 4 |
| must items met | 125 of 264 | 172 of 264 | 14 |
| must_not broken | 2 of 134 | 3 or fewer of 134 | 3 |
| threads passing everything | 0 of 30 | 1 of 30 | 2 |
| words in a reply, median | 156 | 130 | 6 |
| seconds to the first draft, median and 90th percentile | 56 and 73 | 58 and 92 | 6 and 15 |

Where the time goes: writing the first answer first (about 47 percent of the session), then the send-backs (about 25), then deciding what to read (about 20). The company's guide is named in fewer than half of the 28 turns that expect it (decision 31). What would prove me wrong about the fixes: fewer than 66 replies passing, or must items under 150, which would say the 20 threads of the check runs were easier than the other ten.
