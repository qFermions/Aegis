# Package 1: independent review, round one

Three reviewers who had not written the code read a frozen copy of commit 93238ebc (recovery, approval, tests and
documents). A second agent then tried to refute each finding and confirmed all 31. Tests were written first and run red
(`../red/review-red.txt`), then the code was changed. Everything ran on a computer with fake Slack only.

`mutations.txt` beside this file: each guard taken out of a scratch copy, one at a time, and the test that notices.

| id | severity | what was wrong | outcome |
|---|---|---|---|
| R1 | critical | The guard for a folder restored without its send log goes away as soon as anything writes to the log, because SendLog.append creates the file. | fixed: clear and reconcile need a whole log; restored leaves the folder shut until it ends well. Test: "a folder restored without its send log stays shut until every open draft is held" |
| R2 | critical | restored() marks a message unclear only when the backup's own text for it is not empty. | fixed: restored holds both messages of every open draft. Test: "a draft that had no reply in the backup is held for one all the same" |
| R3 | important | Once the reply is out, an IT note whose approval does not cover it any more can never be sent, and the refusal names a command that is itself refused. | fixed: a left over IT note can be read and approved again, or recorded as posted by hand. Test: "an IT note left over after its reply ..." |
| R4 | important | On a state folder from before this change, one edit of an old draft blocks every post with a false statement. | fixed: the log starts at the first numbered change of a folder from before this version. Test: "a state folder from before this version ..." |
| R5 | important | requireWholeLog reads the send log first and the drafts after it. | fixed: the drafts are read before the log. Test: "another draft posted while the folder is checked ..." |
| R6 | important | Settling the IT note can turn a draft posted without recording the reply in the thread record. | fixed: the thread record is written after every step that shows the reply is in Slack. Test: "the thread record holds the reply whichever message a person settled" |
| R7 | important | A post cut under the version before this change leaves a lock and no delivery record. | fixed: a lock left by a cut post of the earlier version counts as a reply that may be there. Test: "a post cut before this version left only its lock" |
| R8 | minor | restored() lists every open draft as waiting for a look, including one the kept log shows was fully sent. | fixed: restored records what the log knows at once. Test: "after a restore, what the log knows is recorded at once ..." |
| R9 | minor | A message link is refused when the record has no channel. | fixed: the held IT note names its channel, so a link is taken. Same test as R8 |
| R10 | minor | Two people can hold the claim on one lock at the same time, and one of them removes the other's claim file. | fixed: a claim let go in between is tried again at the same number. Test: "of three people at one hold only one has the claim ..." |
| R11 | minor | review clear on an old posted draft that still has a lock does its work and then fails with a JavaScript error. | fixed: clear of a draft with no reply record says only that it is cleared. Test: "a posted draft from before this version whose lock stayed ..." |
| A1-stale-look | critical | A person's word that a message is not in Slack (reconcile --result missing, or clear) is applied to whatever attempt is uncertain when the command runs, not to the attempt they looked for. | fixed: a look names the attempt it was about. Tests: "a look names the attempt it was about", and on the page "a post that ended unclear is settled on the page" |
| A2-posted-draft-stuck | important | The post of a leftover IT note is held to the approval, but a posted draft can never be approved again: outbox.approve, edit and reject take only draft or approved (outbox.js:193, 209, 225). | fixed with R3 |
| A3-page-approved-dead-end | important | The page has no Approve for an approved draft whose approval no longer covers it, although outbox.approve allows it and the command line can do it. | fixed: the page offers a new approval and says why. Test: "the page offers a new approval when the old one covers the draft no more ..." |
| A4-old-revision-after-restore | important | The send log keeps the review code of each message it sent, but nothing compares it with the draft when a sent reply is taken over from the log. | fixed: an IT note is held to the revision whose reply is in Slack, and a restore voids approvals. Test: "an approval that came back with a backup sends nothing ..." |
| A5-found-never-named | important | When the answer to the reply is lost and the reply is in the thread, no message on the command line says what to run. | fixed: every message names both ways on. Test: "every message after an uncertain post says what to run ..." |
| A6-page-post-ignores-code | minor | The Post form carries the review code of what the page showed, but the post action never compares it, so Post on an open page sends a text that page never showed. | fixed: Post is refused when the draft is not what the page showed. Same test as A3 |
| A7-crlf-false-edit | minor | The page compares the form's text with line ends made LF against the stored text as it is. | fixed: line ends are compared alike. Same test as A3 |
| A8-refusal-raw-field | minor | The new refusals put fields of the draft's file into the message (thread key, channel, customer id, the destinations kept in the approval), and main prints e.message as it is. | fixed: every error text goes through visible(). Not covered by a test of its own |
| A9-thread-record-hides-post | minor | recordReply runs after the reply was sent and the draft marked posted, but before anything is printed. | fixed: a thread record that cannot be written is reported and nothing else is hidden. Test: "a thread record that cannot be written never hides what was sent" |
| TD-1 | important | A posted draft whose IT note is still to be sent cannot be re-approved. | fixed with R3 |
| TD-2 | important | On the first use after the upgrade, a normal state folder is refused as 'restored or moved without its log', which is false. | fixed with R4 |
| TD-3 | important | After 'restored', the link of a found IT note is refused with a message that says a link is accepted. | fixed with R9 |
| TD-4 | important | The documented restore path gives an instruction that cannot be followed. | fixed with R8 |
| TD-5 | important | When the reply's answer was lost and the person finds the reply in the thread, no message says what to run. | fixed with A5 |
| TD-6 | important | A draft restored as waiting, with its reply missing and its note found, has no way on, not even reject. | fixed: an IT note that is out blocks only a change of the note. Test: "a draft whose IT note is out and whose reply is not ..." |
| TD-7 | important | The decision 28 test does not catch one form of the wrong implementation its comment names. | fixed: "a clear that comes late finds another hold and refuses ..." (removing the second look at the lock now fails it) |
| TD-8 | important | Several new guards can be removed with every one of the 135 tests in approval, launch, review, post, outbox, app and session still passing, so nothing in those files proves them. | fixed: "the guards around a post hold ..." and "an auto post records both messages ..." (mutations.txt) |
| TD-9 | minor | add() now creates the send log beside the state folder before it stores the draft. | fixed: the app does not start when the send log cannot be written. Test in app.test.js |
| TD-10 | minor | Two documents still describe the old interface. | fixed: DESIGN.md, owner-setup.md and the thread runner README name the current commands |
| TD-11 | minor | The last assertion of the new page test accepts either 'Posted in the thread after review' or the message's ts. | fixed: the page test asks for the words the page shows, not one of two |
