# Batch 13: the breaker on the shape check (task 1)

The breaker is an Opus worker at high effort that attacks and does not fix. Its question: the smallest answer that breaks its shape and still gets through the check, or that makes the check loop, hang or misbehave. It edited nothing in the repository; its probes and outputs are copied into `breaker/round1/` (local paths masked, one long dash a probe used as input written as a hyphen; the stream of its one real session is left out).

## Round 1, at `11c015de` (the checked code is unchanged up to `fbb757f0`)

Eight findings. Two block reporting task 1 as holding: F1 and F2.

| # | Finding | Smallest form | How bad | Decision |
|---|---|---|---|---|
| F1 | Two patterns the check uses take minutes on a long run of spaces: `CLOSING_HEADING` (`scripts/eval/judged/checks.js`) and `MODE_LINE` (`scripts/demo/answer.js`). The launchers' own re-check has no time limit | `Mode: Engineer answer`, then `## Human-run and read-back` followed by 700 spaces and `x`: 33.5 s; ask-aegis took 115 s on a 1,000-byte answer (`round1/timing-closing.out.txt`, `timing-small.out.txt`, `launcher-hang.out.txt`) | hangs the launchers, and the judged runner even without the shape check (the closing pattern is batch 12d's) | fix: both patterns made linear, a 100 KB test |
| F2 | A mode the readers cannot read gets no fault | `Mode: Fix card`, `## Fix card`, then a 196-word card; also `### Fix`, `## Fix:`, `# Fix`, a card in a quote, `Mode: Engineer answer (networking)` over a body with no closing section, and an answer with no mode line | a wrong shape gets through unnamed (the desk's and the judged mode rows do fail it). In the saved batch 12 and 12d dev runs 6 of 168 answers had no readable mode | fix: two more faults that only send back more, `mode-not-named` and `card-not-found`; the readers themselves are not loosened |
| F3 | A second card, or an Engineer or Incident section under another mode line, is never checked | a right card followed by a 196-word second card | gets through unnamed | fix: every card is read; the closing check runs whenever such a section is present |
| F4 | A closing section present in name only passes, in the shape check and in the judged human-confirmation and read-back checks | `- Runs it: -. Confirms first: -. Verify: -.`; `Runs it: I will run it myself. ...` | gets through unnamed | fix: a value needs a word of letters; a first-person or assistant runner is refused; a heading inside a code fence opens no section |
| F5 | Ask first: full-width question marks and questions with no mark are not counted; a question mark in a URL is | three questions ending in full-width marks | gets through unnamed; one false send | fix the full-width mark; the other two are listed for the owner |
| F6 | The fault line put first makes the mode readers see no mode, so an answer left at fault fails the mode rows on top of its real fault | any answer still at fault after two sends | wrong extra failures; the judge reads the launcher's line | fix: the checks read the session's own answer; the line is added for the person |
| F7 | The count restarts if the prompt id changes between stops or the state file is deleted | five stops with five prompt ids: five sends | not reachable by a session (no write tool; the id held in the real runs) | hardening: no reset while the CLI says a stop hook is already active |
| F8 | With `TMPDIR=/private/tmp` only one form of the state folder is denied | `round1/deny-rules.out.txt` | a session could at most read a count and fault ids | fix: both forms always denied |

Smaller slot gaps it listed: a label followed by a blank line reads as 0 words; `### Stop if` as a label is not read; words joined with slashes undercount; one 45-word step passes while the "Do this" total stays within 70.

What held: no send loop is reachable by a session (two sends per prompt, then the fault shown, a fourth stop sends nothing); the text sent back never carries answer text (60 crafted answers); bad state files and bad events fail open; a link at the state file is replaced, never written through; the hook adds no access; every other 2 MB hostile input finished in 307 ms or less.

Not tried: the real CLI's own limit on continuations (its one real session, on the small model, was refused by the usage limit at no cost); the chat beyond reading its code.

## The fixes for round 1 (shape builder, merged in `4cd7194f`; each test committed red before its fix, files under `breaker/`)

| # | Fix commit | Red and green |
|---|---|---|
| F1 | `ef581c6d` (red `80d7ccce`): both patterns linear, the accepted forms the same (`shape-timing.test.js` compares old and new); every reader under 300 ms on 112 hostile inputs of 100 KB (`f1-sweep-before.txt`, `f1-sweep-after.txt`) | `f1-*` |
| F2 | `b3c274c2` (red `e94854e5`): two faults that only send back more, `mode-not-named` and `card-not-found`; a lone carriage return is a line end | `f2-cr1-5-*` |
| F3 | `53655a1f` (red `2e35eab5`): every card is read; the closing check runs whenever an Engineer or Incident section is present | `f3-*` |
| F4 | `42cd6977` (red `c4821a25`): a closing part needs a word of two or more letters; the first person or the assistant is refused as the runner; a heading inside a code fence opens no section. On batch 12d's 82 saved answers no check and no verdict changes (`f4-verdict-changes-batch12d.txt`) | `f4-*` |
| F5 | `69143193` (red `99aec453`): the full-width question mark counts. Left as they are and said in section 12: questions with no mark, and a question mark inside a URL | `f5-*` |
| F6 | `7e7f3e9d` (red `0555eeba`): every check reads the session's own answer; a forged "Shape check:" first line is a `mode-not-named` fault | `f6-cr1-1-*` |
| F7 | `d1a0a403` (red `0deea4c7`): while the CLI says a stop hook is active, a changed or missing prompt id never resets the count | `f7-*` |
| F8 | `166f2486` (red `c5fd0ea4`): the state folder is denied in every form | `f8-cr1-7-*` |
| slot gap | `9a4e914b` (red `abec8da4`): each "Do this" step over 14 words is named; two fixture answers shortened to stay inside it | `slot-step-*` |

Left unfixed, with the reason: a label followed by a blank line, `### Stop if` used as a label and words joined with slashes (fixing them changes the card parser or the word counter, which other card rows measure).

## Round 2, at `4cd7194f` (probes and outputs in `breaker/round2/`)

Not all fixes held. F1, F2, F3, F6 and F7 hold; F4 and F8 leaked in part; the new mode fault made false sends.

| # | Result | What the retest showed | Outcome |
|---|---|---|---|
| F1 | holds | every 2 MB hostile line on the two patterns takes 8 ms or less; the round 1 hang input through ask-aegis takes 104 ms at 1 KB and 133 ms at 1 MB; old and new patterns agree on 24.5 million closing-heading inputs and 600,000 mode-line inputs | none needed |
| F2 | holds, with false sends | every round 1 form now raises a fault. But `mode-not-named` held its own list of four exact lines and sent back 21 first-line forms the mode reader accepts (bold, another case, a final period, a quote mark, a byte order mark); 4 of 164 saved real first answers use one | fixed in `1ace6731` (red `r2-false-sends-red.txt`): the fault follows the mode reader's own verdict |
| F3 | holds | a second over-length card is named "card 2 of 2"; an Incident body under another mode line gets the closing fault | none needed |
| F4 | holds in part | "-", "?", a first-person runner and labels inside a fence are caught. Still passing: `(none)`, `_none_` and the like, and "Claude" or "this session" as the runner. New break from the fence tracking: a right closing section after a line that starts with three backticks and is no fence (an inline code span, an indented line) was read as inside a fence, and the judged checks flipped to fail | fixed in `ad3e3717` (values and runner) and the commit before it (the fence rule), red `r2-values-and-var-red.txt` and `r2-fence-red.txt`. Left as the judge's reading: values such as "ok", "unknown", "to be decided" |
| F5 | as decided | the full-width mark counts; questions with no mark, one mark plus several requests, and a question mark in a URL are as in round 1 | listed for the owner |
| F6 | holds | the judge reads the session's own answer, the replay store records it, the fault line goes to the person only | none needed |
| F7 | holds, confirmed on the real CLI | `stop_hook_active` is true on every continuation and the prompt id stays the same; the CLI's own cap ends the turn after 9 blocks in a row; continuations count against `--max-turns` | none needed |
| F8 | holds in part | the `/tmp` form is denied; under `/private/var/...` the `/var/...` form was not | fixed in `8d6b6f8a` |

Other results of round 2: no loop is reachable (the hook stops at two sends); the `last` answer kept in the state file cannot bring back text the session did not write; no path was found for the launcher's line to reach the judge, the replay store or a later session; the slowest check measured was 305 ms (about 285,000 `## Fix` lines, 2 MB). Two real sessions on the small model, 0.0011 US dollars.

Not tried in round 2: whether a chat's fault message reaches the model on later messages; the desk's and the judged runner's recovery path beyond reading the code; the `/var` deny form in a real session.

The four fixes after round 2 have had no third breaker round: they rest on their tests (the breaker's own inputs) and on code review round 2 where its range covers them.
