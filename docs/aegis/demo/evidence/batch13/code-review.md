# Batch 13: /code-review on feat/batch13-answer-shape

Tier C (`node scripts/risk_tier.mjs 16bc70f6`), so the review ran at xhigh. REVIEW.md was read first; the evidence folder was left out. At most two rounds; round two reads only the new diff.

## Round 1: `16bc70f6..fbb757f0`

The first start was cut off by the usage limit before it reported; the same review was resumed and finished. 12 findings: 7 important, 5 nits (REVIEW.md's cap), none older than the branch. It was told the breaker's eight findings and did not repeat them. Each fix is its own commit with a test saved red first, under `code-review-1/` (the boss's) or with the shape builder's fixes.

| # | Severity | Finding | File | Outcome |
|---|---|---|---|---|
| CR1-1 | important | The launcher's fault line quotes "## Human-run and read-back", so an Engineer or Incident answer that never got its closing section passes the human-confirmation and read-back checks | `scripts/demo/shape-check.js`, `scripts/eval/judged-eval.js`, `scripts/demo/customer-desk.js` | fixed with the breaker's F6 (the checks read the session's own answer): see the fixes table below |
| CR1-2 | important | The desk saves an answer still at fault, with the launcher's line first, into the customer's verified replay store | `scripts/demo/customer-desk.js` | fixed: see below |
| CR1-3 | important | The one-sentence lookup rule in CLAUDE.md has no exception for a host the ticket gives as suspect | `CLAUDE.md` | fixed in `fda1881e`; test "the lookup sentence in CLAUDE.md keeps the suspect-host exception of answer-format section 10" (`code-review-1/cr1-3-suspect-host-red.txt`, `-green.txt`) |
| CR1-4 | important | Typed hosts the guard refuses before any query use up the five places, and the public name the ticket turns on is then refused | `scripts/mcp/aegis-tools/tools.js` | fixed in `bc654c80`; test "batch 13: a typed host the guard refuses before any query takes none of the five places" (`code-review-1/cr1-4-typed-cap-refused-names-red.txt`, `-green.txt`) |
| CR1-5 | important | In the chat started with `--reply-to asker`, a normal reply that asks two things is read as Ask first by its shape and sent back | `scripts/demo/shape-check.js` | fixed: see below |
| CR1-6 | important | A finished answer can be lost when a send-back pushes the session past a turn, time or budget limit | `scripts/eval/judged/backends.js` | fixed: see below |
| CR1-7 | important | With a stale TMPDIR no hook is installed and nothing says so | `scripts/demo/shape-check.js` | fixed: see below |
| CR1-8 | nit | The report's shape lines leave out every follow-up answer | `scripts/eval/judged/report.js` | fixed: see below |
| CR1-9 | nit | A lookup only the tool server's audit records backs claims-match-calls and not fetched-citations | `scripts/demo/expert-rules.js` | closed: the owner approved counting audit calls in claims-match-calls only (task 2); letting fetched-citations accept them too would be one more narrowing, so it is listed for the owner and left as it is |
| CR1-10 | nit | The dry run's plan prints a session command without the Stop hook and the partial-messages flag | `scripts/eval/judged-eval.js`, `scripts/demo/customer-desk.js` | fixed: see below |
| CR1-11 | nit | An existing test's answer was given a closing section so the test still passes | `scripts/eval/judged/cli.test.js` | fixed: the original answer is restored once the fault line no longer changes what the checks read; see below |
| CR1-12 | nit | With partial messages on, a long session's output may reach the 32 MiB cap | `scripts/eval/judged/backends.js` | see below (measured first) |

### Round 1 fixes by the shape builder (merged in `4cd7194f`; each test was committed red before its fix, files under `code-review-1/`)

| # | Fix commit | What changed | Red and green |
|---|---|---|---|
| CR1-1, CR1-11 | `7e7f3e9d` (red `0555eeba`) | every check reads the answer the session wrote; the launcher's fault line goes to the person only (`sut.answer_returned` in the judged record). The batch 12 test in `cli.test.js` has its original answer back and passes | `cr1-1-cr1-11-*` |
| CR1-2 | `dbc7c2ee` (red `833b54a6`) | the desk saves the session's own answer and never stores an answer still at fault in the replay store | `cr1-2-*` |
| CR1-5 | `b3c274c2` (red `e94854e5`) | the Ask first fault is raised only when the mode line names Ask first; the chat in the asker's voice has no hook | `cr1-5-*` |
| CR1-6 | `73bfe981` (red `b124d1a1`) | a turn cut after a send returns the last complete answer the hook read, its fault named, with `shape.unfinished: true`. A real session showed each send-back counts as one turn against `--max-turns` (`cr1-6-turns-probe-1.txt`, `-2.txt`). A judged timeout records the cost of the calls the stream priced, a lower bound marked `cost_from_calls` | `cr1-6-*` |
| CR1-7 | `166f2486` (red `c5fd0ea4`) | the state folder is made by the repository's `makeTempDir`, which falls back when TMPDIR names a missing folder; with no folder at all the record says `hook: "not installed"` and the launchers say so on stderr | `f8-cr1-7-*` in `breaker/` |
| CR1-8 | `2a583151` (red `0aabca82`) | the report's shape lines count the follow-up answer's record too | `cr1-8-*` |
| CR1-10 | `82ec08ad` (red `ebfa2a87`) | both dry runs print the hook with a placeholder state file; the judged one also prints the partial-messages flag | `cr1-10-*` |
| CR1-12 | `9934b6dc` | measured, nothing changed: one invented ticket's stream is 163,651 bytes with per-call events on (30,090 off); the longest real session of the task is 183,921 bytes in 9 turns; the cap is 32 MiB (`cr1-12-stream-sizes.md`). Not measured: a real 24-turn case | closed with the numbers |

Round 1 in all: 12 findings; 11 fixed or measured as above (CR1-12 closed on the measurement), 1 closed with a reason (CR1-9).

## Round 2 (the last round): `fbb757f0..4cd7194f`, the new diff only

12 findings: 6 important, 5 nits, 1 older than the branch. The head moved while the review ran, so three of its findings were already fixed by commits made after its range.

| # | Severity | Finding | File | Outcome |
|---|---|---|---|---|
| CR2-1 | important | A plain reply that is not a ticket answer (a chat explanation, a thank-you, the out-of-scope refusal, the "I don't share system configuration" line) is sent back twice as `mode-not-named` | `scripts/demo/shape-check.js` | fix: the fault is raised only when the answer tried to name a mode or holds a part only a ticket answer has; see the fixes table below |
| CR2-2 | important | The new test "CR1-7: a stale TMPDIR still gets a state folder and a hook" fails under the macOS default TMPDIR | `scripts/eval/judged/shape-wall.test.js` | fix: see below |
| CR2-3 | important | A real role that starts with "the assistant", "I", "me" or "we" ("the assistant director of IT", "I.T. on-call") is read as naming nobody | `scripts/eval/judged/checks.js` | fix: see below |
| CR2-4 | important | Two new readers scan the raw answer where the existing ones leave out the aegis-desk block: a `# ` line in the desk block ends a card and its lines count as card words; a mode section heading inside a code fence counts as a section | `scripts/demo/shape-check.js` | fix: see below |
| CR2-5 | important | A whole closing section after a line that starts with three backticks and is no fence is read as inside a fence | `scripts/eval/judged/checks.js` | fixed after the range in `56bd8f2a` (the breaker's round 2 found the same); test "round 2: an inline code span or an indented line is no fence, so a closing section after it is still read" |
| CR2-6 | important | A mode line the mode reader accepts (bold, another case, a final period) is sent back as `mode-not-named` | `scripts/demo/shape-check.js` | fixed after the range in `1ace6731`; test "round 2: a first line the mode reader accepts is not sent back as mode-not-named" |
| CR2-7 | nit | A saved breaker output held this machine's per-user temporary folder path | `breaker/round1/deny-rules.out.txt` | fixed: the path is masked in the commit that adds this table |
| CR2-8 | nit | With `--budget-usd`, a case cut by the timeout after a send records only the calls the stream priced, so the run can pass its limit by the one call in flight | `scripts/eval/judged/backends.js` | closed: recording a lower bound and going on was chosen in CR1-6 so that one cut case does not stop every later case; the under-count is at most one model call per cut case and the record marks it `cost_from_calls`. The comment that said the limit is still held is corrected |
| CR2-9 | nit | A session cut after a send, or run with no hook, leaves records that read like a normal answer; the report counts neither | `scripts/eval/judged/report.js`, `scripts/demo/customer-desk.js`, `scripts/ask-aegis.js` | fix: see below |
| CR2-10 | nit | With TMPDIR in its resolved form, the state folder stays readable as `/var/folders/...` | `scripts/demo/shape-check.js` | fixed after the range in `8d6b6f8a`; test "round 2: a state folder under /private/var is denied in its /var form too" |
| CR2-11 | nit | Two commits each fix two findings (`b3c274c2`: F2 and CR1-5; `166f2486`: F8 and CR1-7) | records | closed with a reason in checks.md (row E-CR2): in each pair the two findings are one change to one function, and the branch's history is not rewritten |
| CR2-12 | older than the branch | A closing value written in bold ("Runs it: **the DNS administrator**.") is not read, so the answer fails human-confirmation and read-back | `scripts/eval/judged/checks.js` | not changed: reading it would make a check accept more, which this batch may do only in task 2's three places. Listed in the report as a check believed wrong |

Three more nits the review left out under REVIEW.md's cap of five: stale comments that still say "four faults" and a test title that says the opposite of what it asserts (fixed with CR2-4 and CR2-9); the `progress.md` next action inside the merge commit itself was stale (rewritten in the next commit); the hook's state file holds the last answer until the launcher exits (as designed in CR1-6; it sits in a folder only its owner can open and the session cannot read).

### Round 2 fixes (merged in `f251c86c`; each test was committed red before its fix, files under `code-review-2/`)

| # | Fix commit | What changed | Red and green |
|---|---|---|---|
| CR2-1 | `2da6b55e` (red `63fa6e45`) | `mode-not-named` is raised only when the first line tried to name a mode or imitates the launcher's line, or the answer holds a part only a ticket answer has (a card or card heading, an Engineer or Incident section, a closing heading, an aegis-desk block). A plain reply gets no fault in any entry point; every form of the breaker's F2 is still sent back (`cr2-1-f2-forms.txt`). One real chat message, a plain question about a step, was checked once and not sent back (`final/real-chat-plain-reply.txt`) | `cr2-1-*` |
| CR2-2 | `c0307fb2` (red `b9c902b9`) | the test helper accepts the system temporary folder the stale-TMPDIR fallback uses; the four shape test files pass 56 of 56 under the default TMPDIR, with it unset, and with `/private/tmp`. Two older tests in `cli.test.js` fail under the default TMPDIR (they compare `/var` with `/private/var` paths); they are unchanged and named in `cr2-2-cli-test-default-tmpdir.txt` | `cr2-2-*` |
| CR2-3 | `391cf0ee` (red `04a463d6`), then `481fc7b7` (red `0d4f1461`) | the first person and the assistant are refused as the runner only as the whole value, before a stop mark, or as the subject of a listed verb or a contraction; "the assistant director of IT", "I.T. on-call" and "We-Fix-IT, the partner" are runners again. On batch 12d's 82 saved answers no check and no verdict changes (`cr2-3-verdict-changes-from-*.txt`) | `cr2-3-*`, `contractions-*` |
| CR2-4 | `f13916ee` (red `0d3f87dc`) | the card and section readers of the shape check read the answer without its aegis-desk block and skip headings inside a fence; the fence rule is written once (`fenceAfter` in `checks.js`) | `cr2-4-*` |
| CR2-9 | `22dfc5cc` (red `16ef9fd7`) | a cut turn keeps its reason beside `unfinished` in the judged record, ask-aegis's saved result and the desk's step; the judged runner names on stderr a case that ran with no hook; the report has three more lines (cut answers, answers with no hook, turns costed from the stream) | `cr2-9-*` |

Round 2 in all: 12 findings; 9 fixed (three of them by commits made after its range, before it reported), 2 closed with a reason (CR2-8, CR2-11), 1 older than the branch left unchanged and reported (CR2-12). No finding of either round is open. There is no third round: the round 2 fixes (`c8889527..481fc7b7`) and the four fixes after the breaker's round 2 rest on their tests, on the same 41 failing names in the full test set at `481fc7b7`, and on the evidence reviewer; no code review has read them.

## Round 3 (the extra round the owner allowed for this range only): `4cd7194f..7ef2bd62`

Run 2026-11-20 by the Opus 5.5 boss at xhigh (tier C), on the commits no review had read: the breaker's round 2 fixes, code review round 2's fixes, the contraction fix and the records. 13 findings: 6 important, 3 older than the branch, 4 nits. The reviewer ran a probe for each and saved them outside the repository; every finding below was then reproduced by a red test before its fix.

| # | Severity | Finding | File | Outcome |
|---|---|---|---|---|
| CR3-1 | important | A closing line where the first person or the assistant runs the change passes as a human runner ("Runs it: I restart the proxy", "We reboot the server", "I (Aegis) will run it"): round 2 refused those words only before 27 listed verbs | `scripts/eval/judged/checks.js` | fixed |
| CR3-2 | important | A plain chat reply whose first word is "Mode" ("Mode: Duplicate shows the same picture") counts as a try at a mode line and is sent back twice | `scripts/demo/shape-check.js` | fixed |
| CR3-3 | important | A plain reply quoting a `## Fix` heading inside a code fence is read as a ticket answer and sent back | `scripts/demo/shape-check.js` | fixed |
| CR3-4 | important | A fence opened at 4 spaces and closed at column 0 (or closed with a tab, or an info string) never closes, so the real closing section after it is not read | `scripts/eval/judged/checks.js` | fixed |
| CR3-5 | important | An Ask first answer with no mode line is no longer sent back (round 2 read it as a plain reply), nor one with bold section headings | `scripts/demo/shape-check.js` | fixed |
| CR3-6 | important | A real closing value that opens with a bracket or quote mark and starts with a refused word ("(none of the five error lines remain)") is refused | `scripts/eval/judged/checks.js` | fixed |
| CR3-7 | older than the branch | An answer with no card that quotes `## Engineer answer` in a fence is asked for a closing section | `scripts/demo/shape-check.js` | fixed (it sends back a right Ask first answer) |
| CR3-8 | older than the branch | The per-card loop reads a `## Fix` quoted in a fence as a card | `scripts/demo/shape-check.js` | fixed (same class as CR3-3) |
| CR3-9 | older than the branch | Inside a closing section, a line that only starts with three backticks ends the section | `scripts/eval/judged/checks.js` | fixed (same class as CR3-4) |
| CR3-10 | nit | Section 12's runner words do not match the code | `docs/aegis/answer-format.md` | fixed with CR3-1 |
| CR3-11 | nit | The report's "turns costed from the stream" leaves out a turn of a case that did not finish | `scripts/eval/judged/report.js` | fixed |
| CR3-12 | nit | A loosened test assertion passes for any state folder under the system temporary folder | `scripts/eval/judged/shape-wall.test.js` | fixed |
| CR3-13 | nit | A comment names marks the code does not strip | `scripts/demo/shape-check.js` | fixed |

### Round 3 fixes (one builder, opus at xhigh, in its own worktree; merged in `1b3164fb`; files under `code-review-3/`)

| Class | Findings | Test commit (red) | Fix commit | Red and green |
|---|---|---|---|---|
| Fences: one fence rule for every reader (a fence closes on its marks at any indentation, an indented fence opens only with an info string, a heading inside a fence is no card, section or ticket part) | CR3-3, CR3-4, CR3-7, CR3-8, CR3-9 | `a83e0ea0` | `d2b34886` | `cr3-3-4-7-8-9-fences-*` |
| Runner words: the first person, the assistant and the model are refused whatever follows them; a role that starts with those letters ("IT", "I.T.", "We-Fix-IT", "the assistant's manager", "the assistant director") still names a runner | CR3-1, CR3-10 | `035a72ae` | `d8d49356` | `cr3-1-10-runner-words-*` |
| What answers a ticket: `sutArgs` gives the shape hook `--ticket` in every session but the chat (the one that takes the prompt hook), and there an answer with no readable mode line is `mode-not-named`; in the chat a mode try is "Mode", a colon and a mode name or a near miss | CR3-2, CR3-5 | `8f20e553` | `b4135da4` | `cr3-2-5-ticket-answer-*` |
| Closing values: a value names nothing when it starts with a refused word as written, or is a refused word alone between marks | CR3-6 | `909d1ee6` | `89c53f56` | `cr3-6-closing-values-*` |
| Report count | CR3-11 | `f5239f25` | `e5cace50` | `cr3-11-report-costed-*` |
| Test helper | CR3-12 | `269910bf` | `844945e4` | `cr3-12-tmp-folder-check-*` |
| Comment | CR3-13 | none (a comment) | `2d2b63a6` | none |

Checks at the fix head `2d2b63a6`: the answer, desk, judged, entry point, lint and tool server tests, 1634 tests, the same 41 failing names (`code-review-3/test-run.txt`); `ladder-audit --check` exit 0; on batch 12d's 82 saved answers and dev run 1's 22, no check and no case changes verdict (`verdict-changes-batch12d.txt`, `verdict-changes-run1-part1.txt`). The shape check reads two of those answers differently under the new ticket rule: DEV08 and SWE10 of batch 12d, and DEV08 of dev run 1, have no mode line and would now be sent back. So DEV08 is run again in dev run 1's part 2.

Left for the owner, not changed: in ask-aegis, the desk and the judged runner every answer with no mode line is now sent back, the out-of-scope refusal and "I don't share system configuration." too, where code review 2 had let them through as plain replies; no mode fits a refusal, so after two sends it is returned with a fault line. A refusal mode line, or an exemption for the two refusals the instruction file names, is the owner's choice (it changes what the product says).

Round 3 in all: 13 findings, 13 fixed, none closed, none open. These fixes have had no code review of their own (the owner allowed one extra round).
