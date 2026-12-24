# Package 1, review round two: 15 findings, all fixed

Two fresh reviewers read only the changes of round one's fixes and reproduced each finding on a private copy. Twelve new
tests were red on the code they reviewed (`../red/review-2-red.txt`) and are green now
(`../green/slack-suite-round-2-fixes.txt`, 435 of 435). Two more tests (S3, S4) cover guards that worked but that no test
would have missed. S7 and S5 have one test each, counted in the twelve.

| Id | Severity | What was wrong | What it does now |
|---|---|---|---|
| C1 | critical | A draft from before this version was approved with no numbered revision, so a backup of it, restored without the send log, looked whole and both messages went out again | Approval numbers the revision, so such a folder is refused until `review restored` |
| C2 | critical | After a restore the person was sent to the IT channel of the old approval; the note was in the newer one, so a true "it is not there" sent it twice | Both channels are named and a link from either is taken; the config's current one comes first |
| C3 | important | With the log lost, a restore counted attempts from 1 again, so an old look settled the new hold | The attempt after a restore is the time in seconds, which no earlier look can name |
| C4, S2 | important | After a post cut once the reply was recorded as sent, the refusal named a command that is itself refused | The refusal says the reply is in Slack already, or that nothing was sent, and names `review clear` |
| S1 | important | When the draft could not be marked after both messages went out, the person saw only a file error | The person is told what is in Slack, that the draft is held, and the command that records it |
| S3 | important | No test failed when the send log check asked only whether the file exists | A test with a log older than the folder |
| S4 | important | No test failed when an approval of a left over IT note took changed texts with it | A test for both texts |
| C5 | minor | An auto post cut before this version read as not sent | It reads as "may be in Slack" |
| C6 | minor | A send log whose last line had no line break took the next record on the same line | The record gets a line of its own |
| C7 | minor | A note posted by hand after the IT channel changed was refused with its link | The current channel is used and recorded |
| C8 | minor | A clear that arrived after someone else had settled the hold still wrote its person into the history | It is refused with "a moment ago" |
| S5 | minor | An auto post that a person found in Slack was kept in the thread as reviewed by a person | It is kept as an auto post |
| S6 | minor | The page had no way on for a post cut before it sent anything | A "Free this draft" form with a name |
| S7 | minor | "No open draft waits for a look" was printed beside "not held" | Printed only when every open draft is held |

The test for S1 stands in for a folder that cannot be written by making the mark itself fail: a real folder permission
stops neither root nor Windows, and `writePrivate` sets the folder's mode back on every write.

What this round found right: 244 kills, one at every write of post, approve, restored, clear and reconcile, never sent a
message twice when the person answered truthfully. Three posts at once, and a clear, a reconcile and two posts at once,
gave one reply. Of about 40 wrong versions of the code, all were caught but S3, S4 and two that change nothing.
