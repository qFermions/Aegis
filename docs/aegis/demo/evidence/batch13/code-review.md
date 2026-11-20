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
