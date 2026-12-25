# Thread runner (batch 16, task 20)

`run.js` replays each development thread turn by turn through the real Slack app code (`apps/slack/src/simulated.js`)
against a fake Slack. It saves what each turn produced and scores it. Every number it writes is labelled
"simulated: fake Slack, fake adapters, demo company".

## Run it

```
node scripts/eval/thread/run.js --threads scripts/eval/thread/dev-threads.jsonl \
  --out <a folder of its own outside the repository> --label "<text>" [--budget-usd N] [--only <thread id,...>] \
  [--adapters on|off] [--execute]
```

- Without `--execute` it is a dry run: it prints the plan (threads, turns, lanes, companies, image turns, the session
  and judge commands, the reviewer steps, the limit, and what earlier parts kept), starts nothing and makes no folder.
  Exit 4.
- With `--execute` it runs, writes `summary.json` and `report.md` in `--out`, and exits 0. Exit 1 is an input error, a
  refused path or a pre-flight miss.
- The pre-flight (`scripts/eval/judged/preflight.js`) is one small sealed session before the first turn of every part, a
  resumed one too, denied what the app denies a turn. A miss starts no turn and records none (rows in `preflight.json`).
- `--adapters off` runs the threads as in an outage: every directory read fails, so no device serial is known and no Jamf or
  Fleet read runs. The reply must then say it could not check them. The guides and the session's own tools stay on.
- To resume or add to a run, run the same command again with the same `--out` (see "Running again").

## Where things live, and why

- `--out` must be outside the repository and must not hold it. It is also the app's state folder, and
  `src/session.js` denies every session its state folder. Every session is therefore denied the whole run folder: the
  saved replies, the scores, the judge's notes, and any thread file copied into it.
- The thread file holds the expected decisions a judge grades against, so sessions must not be able to read it. It
  must be under the repository's `scripts/eval/` (a read-deny rule of every sealed session) or inside `--out`. Any
  other place is refused, both the path as given and the file a link points to, with a message to copy it into `--out`.
- `run.json` in `--out` records the thread file's sha256 and every part. A later part over a changed thread file is
  refused: use a new `--out`. So is a part with `--adapters` set the other way.

## What one turn does

1. The asker's message goes through `startSimulated` for its company (`config/demo-company` or
   `scripts/eval/thread/companies/google-stack`). An image turn's PNG is a file in the fake Slack, which the app
   downloads with its bot token.
2. The app runs its lookups and one session (in tests, a scripted session; in a real run, `claude`).
3. The draft is approved unedited (`review.js approve <draft> --by simulated-reviewer --code <review code>`) and posted
   (`review.js post <draft> --fake-slack <the fake Slack>`). The next turn continues that Slack thread.
4. A failed post (review exit 2) taints that turn and every later turn of its thread. A turn that fails (a session
   error, or no draft or no reply to post) counts as a failed reply and taints every later turn. Tainted turns still
   run and are saved, but they are counted apart.

Saved per turn under `saved/<thread>/turn-<k>/`: `reply.txt`, `it-note.txt` (when there was a draft) and `turn.json`.
`turn.json` holds the state, the reply, the session (model, cost, turns, time), the post, the costs, the timings and an
audit: tool calls, the lookups log, fake MDM calls, guide excerpts, the fake Slack calls and any problems. It also holds
the scores and the judge's verdict. Every turn record is also appended to `results.jsonl`, where the latest record of a
turn wins.

## Scores

- Reply (a) to (e) and other: `contract.replyChecks`, given the same inputs as the app gives it, the lookup kinds the
  company has set up among them. IT note (f): `contract.itNoteChecks`. Outbox (g):
  `contract.outboxChecks` over the fake Slack calls.
- Lookups: expected (from the thread file), ran (an ok app lookup, guide excerpts given, or a tool call that did not
  fail), named in the reply, expected and not run, and ran and not named.
- Send-backs (`send_back` in each record): how often the session's Stop hook sent the answer back (0, 1, 2; null when its check never ran), the letters sent each time, those left, and the seconds from the first finished answer to the last; the summary counts sends 0, 1 and 2 over the turns that have a number, and the median seconds over the turns sent back.
- Judge: must and must-not, using `scripts/eval/judged/judge.js` and the pinned judge model. The judge also sees the
  previous reply posted in the thread (continuity).
- `summary.json` and `report.md` hold each measure with its numerator and denominator, for all turns, each lane, each
  company, and tainted turns apart. They also give speed per lane: the median and p90 seconds from the message to the
  first draft, and the three largest phases.

(g) needs a time (`at`) on every fake Slack call. Until `apps/slack/e2e/fake-slack.js` stamps one, (g) fails on every
turn with "has no time". The runner reports that and does not invent times.

## Limit

`--budget-usd N` is checked before each turn against the session and judge costs spent so far. The next turn is taken
to cost as much as the dearest turn so far, or 1 US dollar before the first turn. A session or judge that reports no
cost stops the run under a limit. A session that hits a usage limit stops the run whatever the limit, and the run says
so. Turns not run are saved as CUT.

## Running again with the same --out

Turns that are OK and untainted are kept. Each thread runs again from its first turn that is not (cut, failed,
tainted or never run), and every later turn of that thread runs again too. A resumed thread continues the Slack thread
of its last kept turn. The app's thread record is first cut back to what that turn left, so the session does not see
a failed attempt. When that record is gone, the thread runs again from its first turn. `summary.json` and `report.md`
are rebuilt over all parts joined.

## Tests

- `node --test scripts/eval/thread/run.test.js`: the runner under a scripted session, the in-memory fake Slack of
  `fixtures/fakes.js` and the judged tests' fake claude CLI. No socket opens, so it runs under the battery's socket
  tripwire. Each test names the wrong runner it catches.
- `node scripts/eval/thread/fixtures/smoke.js <new folder outside the repository>`: one run wired as a real run is:
  the HTTP fake Slack on 127.0.0.1, review.js's real WebClient and the app's own image download. It uses a scripted
  session and the fake judge CLI.
