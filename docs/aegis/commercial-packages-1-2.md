# Commercial packages 1 and 2: report

Built 2026-12-23 from the merged base `f46896ef` and put up as one commit in a draft pull request. The commits named below
are on the local branch `wip/commercial-p1p2`, which stays on the computer it was made on. **Nothing is merged, deployed or
connected.** Every result below is from invented people, guides and devices and a fake Slack on one computer.

## Status

- **Package 1, exact human approval: built, tested, reviewed three times.** An approval names one exact version of a draft and
  where it goes. The reply and the IT note each have a record of what became of them, and a message that may be in Slack
  is never sent again until a person says what they saw there.
- **Package 2, guides and claims: built, tested, reviewed, and its fixes read by others twice more.** A session gets whole guide passages named by page and
  heading, not 240 characters. Lines in known wordings that order harm are left out and reported. A stated value is held to the lookup's
  record, and "your guide says" to the passages given. A customer can have guides and nothing else.
- **What this does not show:** no model session ran, so better drafts are not proven. The last thread runs (simulated)
  stay as they were: 78 of 78 replies pass the form checks, and 0 of 30 threads are fully correct. These are two
  different things, and this work was not tuned to those threads.

## What changed

| area | files (all under `apps/slack/src/` unless named) |
|---|---|
| what an approval covers | `approval.js` (new), `outbox.js`, `post.js` |
| what became of each message | `delivery.js` (new), `outbox.js`; the send log `<state folder>.sends.jsonl` beside the state folder, ids only, no texts |
| the two ways a person reviews | `review.js`, `page.js`; new commands `reconcile` and `restored`; `--code` and `--attempt` |
| guide search | `guides.js`, `planted.js` (new), `app.js`, `session.js` |
| claims | `claims.js`, `contract.js`, `devices.js`, `lookups.js`, `send-back.js` |
| guides only | `guides-only.js` (new), `config.js`, `company.js`, `simulated.js`, `fixtures/guides-only/` |
| pages for people | `apps/slack/DESIGN.md`, `docs/aegis/slack/owner-setup.md`, `charter-decision.md`, `reply-contract.md` |

To read: 22 files, 2,210 lines added and 217 removed of product code, 20 files, 3,136 lines added and 42 removed of tests, 11 files, 122 lines added and 34 removed of pages, fixtures and settings.
The saved outputs under `docs/aegis/demo/evidence/commercial-p1/` and `commercial-p2/` are evidence, not code.

## Checks

| check | result | what it proves | what it does not |
|---|---|---|---|
| Slack suite, `node --test src/*.test.js` in `apps/slack` | 500 of 500 (the base had 327) | the listed paths hold against a fake Slack, with real processes killed or paused for the cuts and races | real Slack's answers and timing |
| End to end, `node e2e/e2e.js` | 29 of 29 | the real Bolt app and the real review command work together over HTTP | a live workspace |
| Thread runner and lint tests | 45 of 45, 58 of 58 | the thread tests still read a draft, and the rule register's line numbers are right | the quality of a draft |
| Each new test run before its fix | saved in `red/` | the test fails without the fix, for the reason written above it | three findings of package 1 have no red run: A8 has no test of its own, S3 and S4 test guards that already worked |
| 28 guards of package 1 taken out one at a time | 28 noticed | no listed guard can go without a red test | guards nobody listed; run before the last ten fixes |
| Battery at `d6d9b095` | 3,370 tests, 41 failing in both runs: the same 41 names as before this work, none new; ladder audit and release boundary pass | nothing else in the repository broke | Windows and Linux, which CI runs on the pull request |
| The version before this one on folders this one wrote, `commercial-p1/rollback/` | a posted draft, a lost reply, a refused and a lost IT note, a cut post: it sends none of them again | the change can be taken back | it never sends a left over IT note either: a person posts that one by hand |
| The review page walked by hand (seen, not saved) | a cut post was freed, then its reply and note went out once each | the page's own way back works | the other paths of the page, which only tests cover |

## Reviews

- **Package 1, three rounds, seven reviewers who did not write it.** Round one: 31 confirmed findings. Round two: 15. Round three:
  15, of which 10 distinct. All fixed; one harmless leftover is named in `findings-round-3.md`. The worst: after a restore the
  IT note may be in a channel nothing here names, and a true "it is not there" would have sent it twice.
- **Package 2, three reads, seven reviewers.** First read: 40 findings, 13 critical, all handled, two of them in part.
  Second read, of the guides-only mode: 8, two critical, fixed but for one minor check that is now written as open.
  Third read, of the merged fixes: 16, eight of them critical, where a fix let through what the code before had refused. All fixed.
- **The last fixes of each package were read by nobody but their author.** Three rounds is this repository's limit, so they
  rest on their red tests, the suites and the battery.
- What the reviewers tried and could not break: 688 runs of the approval code killed at each write, and no message sent twice when
  the person answered truthfully, outside the findings above; 650 random sets of guide pages stayed within the
  character limits; no lookup was reached in any guides-only probe.

## What no code here can promise

Without evidence from Slack itself: whether Slack took a message whose answer was lost; exactly-once delivery in general;
whether a message was later deleted or changed; whether a person really read or looked. Also not covered: a state folder
and its send log restored together from the same old backup look whole, so a person has to run `review restored` after
**any** restore; two computers sharing or copying one state folder; posts made with the token outside Aegis.

## Residual risk

- The filters for planted lines and for claims are English word lists. An order or a claim in unlisted wording passes: of a
  reviewer's 84 planted orders 34 still did, and 8 of 152 honest lines were withheld (measured before the last fixes). A
  guide claim with only the actor changed passes too ("IT must approve" where the page says the manager must). Some honest
  lines are refused; each is reported to the person who reviews, and a draft with any problem is
  never posted by itself.
- A question counts as covered by a guide when one passage shares two of its topic words, or its only one stands in the
  page's name or headings. Words are compared, not meaning, so some covered questions go to a person, and two words mentioned in passing
  can start a session. The handoff says that nothing was found, never that the guides hold nothing.
- That a guides-only reply uses only the guides is an instruction to the session, not something code enforces.
- The thread record is still written with no lock, and a process number used again after a restart can make a dead hold
  look alive. Both were so before this work; neither can send a message twice.
- Work on claims also exists in separate copies from batches 17 to 19 that are not in `origin/main`. It was left alone and
  will overlap `claims.js` when it is brought in.
- The first two commits of the local branch hold the local account name in saved test output (the current files do not).
  That is why the pull request is one squashed commit. The local branch itself must never be pushed.
- After a restore the records cannot name every IT channel a note may be in, so the person has to look in each one this
  customer has had since the backup.
- Two misses came with the review's fixes, each the price of an honest line passing: a guide page that says "Give the caller a
  temporary password", and "your new Mac is offline" when the Mac on record is online.
- A misspelled field in a company folder's `company.json` is still ignored; in the config itself it is refused.
- Older than this work and not touched: a reply of 100,000 characters of "a-a-a-" keeps the reply checks busy for about 25
  seconds (`scripts/demo/senior-rules.js`).

## Decisions made here

- An edit or an approval needs `--code`, the code `review show` prints; a reject needs none, so anyone can always stop a draft.
- What a person saw in Slack needs `--attempt`, so an old look cannot free a later try.
- A restore ends every approval: an edit or a reject made after the backup is not in it.
- A plain refusal by Slack may be tried again with no look; anything else counts as "may be there". The client waits 30 seconds.
- The send log sits beside the state folder, not in it, so restoring the folder does not take the record back with it.
- The app does not start when that log cannot be written.
- Planted lines are withheld, not only marked, and shown to the reviewer as page, heading and line number, without their text.
- Limits: 3,000 characters from one page, 6,000 a turn. A guide claim needs more than half its words in one or two sentences of a passage.
- A question no guide covers gets a fixed handoff with no session; it is never posted by itself.
- After a restore the person is told to look for the IT note in every IT channel this customer has had since the backup,
  and an attempt is numbered by the clock, so no look made before the restore can settle it.
- What was stolen, lost, leaked or taken over is never answered from a guide page on something else: it goes to a person.
- An ordinary customer's guide search leaves out function words ("for", "asks"). On the 41 simulated messages used as a
  before and after check, 24 pages left the three given: 13 had shared only such words, 11 gave way to a page with more of
  the message's other words. Nothing was adjusted to those messages.
- A customer entry with a field the app does not know is refused, so a misspelled `guidesOnly` cannot make an ordinary one.

**Tests that existed and were changed.** One assert now says the opposite, because the request does: `guides.test.js`
required a planted line to be in the excerpt, and now requires it to be left out and reported. Widened for new facts: two
lists of Slack calls (a post first asks whose workspace it is), one list of files a session may not read (the send log
joined it), the keys of a found lookup entry (`values`), and the start of a quoted guide line (`> `). Elsewhere only the
setup of a test changed: a review code, an attempt number, a workspace name, a passage that holds what the text says.
Two texts of package 2's own first tests changed, as the review found them untrue: "This is not covered by the guides Aegis
has" is now "I did not find an answer to this in the guides I have", and the problem line says that the search found no
page, not that no page covers the question.

## For the owner to decide

1. May a guide line that is left out still let the rest of the draft be posted by itself? Now it may not.
2. May a guide's honest step "turn protection off" be shown once an owner approves it? Now it is always withheld.
3. Are 3,000 and 6,000 characters right, and is "more than half the words" the right bar for a guide claim?
4. Should the fixed handoff tell the asker what to do at once about a stolen device or a suspicious message? Now only the
   IT note says to treat it as a security incident first.
5. Should a guides-only customer be kept out of posting by itself altogether?

## Undo

To drop everything, close the pull request; after a merge, revert its one commit, which puts the code back to `f46896ef`.
That commit holds both packages, so package 2 alone is taken back from the local branch `wip/commercial-p1p2`: revert its
four code commits, `d6d9b095`, `6dc7af7b`, `51e2367f` and `9f31f2c2`, in that order: tried in a private copy, all apply cleanly and package 1's own suite then passes, 390 of 390 (`commercial-p2/final/undo-package-2-slack-suite.txt`). A
state folder used with this version keeps working with the old one, but the old version ignores the send log.

## Next action

The owner reads the draft pull request and answers the five questions below. `/security-review` and then `/code-review` run on
it before it is marked ready; neither has run yet. A thread run (simulated) is what would show whether the
longer passages make better drafts; it uses model sessions, so it waits for the owner's go.

## Not checked

Real Slack, a real workspace and real people; how a model uses the longer passages; Windows and Linux, until the pull request's CI has run; a power cut in the
middle of a write; two computers on one state folder; guide pages and claims in other languages than English; posting by
itself with these checks, beyond the fake Slack.

## Five questions before a merge

1. What does an approval cover now, and what ends it?
2. Slack's answer to a reply is lost. What does Aegis do, and what does the person do?
3. Why is the send log beside the state folder and not in it?
4. How is this work undone?
5. What was not checked?

<details><summary>Answers</summary>

1. One revision of the reply and the note, the customer, the workspace, the help channel, the thread and the IT channel
   (`approval.js`). Any change to one of them ends it, and so does a restore.
2. Aegis holds the draft, says the reply may be there, and sends nothing. The person looks in the thread and records what
   they saw with `review reconcile` or `review clear`, naming the attempt they looked for.
3. So that restoring the folder from a backup does not take back the record of what was sent.
4. Close the pull request, or after a merge revert its one commit. The version before works on the same folder.
5. The list above; first of all that no model session ran, so better drafts are not proven.

</details>
