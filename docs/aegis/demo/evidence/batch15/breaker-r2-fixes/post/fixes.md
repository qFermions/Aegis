# Batch 15, breaker round 2: the posting fixes (R2-S1, R2-S2)

Base `4f63e8b3` (wip/b15-boss head), branch `wip/b15-fix2`. Findings: the breaker's round 2 report, R2-S1 and R2-S2
(`<home>/aegis-demo-runs/batch15/breaker-r2/report.md`). Every run below is in this folder, with the repository path
written `<repo>` and the home folder `<home>`.

| finding | test (file and name) | red run | fix commit | green run | wrong implementation caught |
|---|---|---|---|---|---|
| R2-S1 | `apps/slack/src/review.test.js`, "a post that may have reached Slack holds the draft until a person looked in the thread and cleared it" (test commit `dde18b1e`) | `R2-S1-red.txt`: 1 of 5 fail (4 older pass) | `1dba59c2`, then `823eb306` (the two older assertions, see Deviation) | `R2-S1-green.txt`: 92 of 92; `R2-S1-probe-after.txt`: the breaker's probe, 1 reply in the thread (2 at the base) | the base code: it says nothing was posted and removes the lock in its `finally`, so a second post puts the reply in the thread twice. Also caught: a mark kept only in the lock file, so deleting that file by hand is enough to post again (`mutations.txt` R2-S1 M0 and M1) |
| R2-S2 | `apps/slack/src/app.test.js`, "auto-post takes the post lock, keeps it after a failure that may have reached Slack, and is never labelled a person's" (test commit `2915910e`) | `R2-S2-red.txt`: 1 of 14 fail (13 older pass) | `d51b2b83` | `R2-S2-green.txt`: 93 of 93 | the base auto path, which takes no lock (the posts went out with no lock file). Also caught (`mutations.txt` R2-S2 M1 to M3): every posted reply labelled a person's; only PostRefused counted as "sent nothing", so a charter withdrawn after the start leaves the draft locked; an auto path that neither marks the draft nor keeps the lock after a reset |

## What the person sees now

- After a post that may have reached Slack (any failure but postDraft's own refusals), `review post` exits 2 with:
  `review: the post failed (<error>) and may have reached Slack, so the draft is held: look in thread <ts> of <channel>.
  If the reply is there, do not post it again. If it is not, run review clear <id> --by <name>, then post again`.
- The lock file stays, the draft stays approved and is marked (`postUnclear`, history action `post unclear`), and
  `review list` shows its status as `approved, post unclear`.
- A second `review post` is refused by the lock. The message says to look in the thread first and names `review clear`.
  Removing the lock file by hand is not enough: postDraft refuses a marked draft.
- `review clear <id> --by <name>` (needs `--by`; refused when the draft has no mark and no lock) records who cleared it
  in the history, removes the mark and the lock, and the draft can be posted again.
- An auto post (switch off; it stays off) takes the same lock. After a failure that may have reached Slack it keeps the
  lock, marks the draft (by `auto-post (owner charter)`) and warns `may have been auto-posted ... held until a person runs
  review clear`. Its thread record carries user `auto-post`. The next prompt calls it "posted in the thread by the
  auto-post switch, with no person review".

## Suites

| suite | result | file |
|---|---|---|
| `cd apps/slack && node --test src/*.test.js` | 93 of 93 (91 at the base, plus the 2 new tests) | `R2-S2-green.txt`; base: `baseline-unit.txt` |
| `cd apps/slack && npm run e2e` | 25 of 25 (25 of 25 at the base) | `e2e.txt`; base: `baseline-e2e.txt` |
| `TMPDIR=/private/tmp node --test` (worktree root) | 2821 tests, 42 fail: the 41 baseline names plus "no file of this batch holds a long dash", which fails at the base too (its file is batch 14 evidence) | `repo-suite.txt` |

## Deviation

`823eb306` adds a `review clear --by tech-1` step, asserted to exit 0, before the two re-posts that breaker N2's tests
make after a `postMessage` that threw a plain error (`review.test.js` lines 95 and 127 at `1dba59c2`). It removes nothing.
The no-rewrite rule and R2-S1 clash. A plain error cannot be told apart from a reset after Slack took the reply, so
"post again at once" is exactly what R2-S1 removes. The only way to keep both tests unchanged is to release the lock on
an error with no code, which fails open. The change only refuses more. N2's point still holds through the clear: a failed
post is not stuck for good. Run `R2-S1-fix-run.txt` shows those two assertions failing on `1dba59c2` alone (92 tests, 90
pass). To drop the change, revert `823eb306`.

## Follow-up: no retry on the clients that post, the message, DESIGN.md

| Item | Test commit (red) | Fix commit (green) | Red run | Green run |
|---|---|---|---|---|
| Client retries could send a post twice | 6427a6a5 | 8a9d83b0 | retry-red-unit.txt (95, 2 fail), retry-red-e2e.txt (26, 1 fail: 4 chat.postMessage calls in 20 s) | retry-green-unit.txt (95 of 95), retry-green-e2e.txt (26 of 26) |
| "the post failed (undefined)" | d843de59 | 45c8d1d9 | item4-red.txt (7, 1 fail) | item4-green.txt (96 of 96) |
| DESIGN.md Posting note and thread sentence | | 921e7f6f (docs only) | | |

- Wrong implementation the retry tests catch: the default client (Slack's WebClient policy, retries 10, factor 1.96821,
  randomize). Mutations: mutations-retry.txt, four, each fails its test (M1 review.js default client as before; M2
  createApp passes the caller's options as they are; M3 no retry only as a default the caller can override; M4 one
  retry).
- e2e: the loopback fake Slack gets dropPosts (records a chat.postMessage and drops the connection unanswered). Before
  the fix the review.js child sent it 4 times in 20 seconds and was cut with no mark; after it, one call, exit 2, the
  draft held as post unclear.
- The older review.test.js check of the --fake-slack options (deepEqual on what makeClient receives) is unchanged and
  passes: NO_RETRY is added in the default client only, after the options are recorded.
- Side effect: a 429 is no longer retried by the client, so it is held as post unclear although Slack did not take it,
  and Bolt's auth.test at start is not retried either.
- At the head (921e7f6f): head-unit.txt (96 of 96), head-e2e.txt (26 of 26).
