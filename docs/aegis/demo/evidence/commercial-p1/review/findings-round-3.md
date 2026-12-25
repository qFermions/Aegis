# Package 1, review round three (the last): 15 findings, 10 of them distinct, all fixed

Two fresh reviewers read only the changes of round two's fixes and ran each finding on a private copy. Nine new tests were
red on the code they read plus one later commit (`../red/review-3-red.txt`) and are green now. **No reviewer has read these
last fixes**: three rounds is the limit in `CLAUDE.md`, so they rest on their tests, the suites and the battery.

| Ids | Severity | What was wrong | What it does now |
|---|---|---|---|
| R3-1, T2 | critical | After a restore without the send log, the IT channels known here were given as all there are. A note sent to another one was truly not there, so the true answer sent it twice, and its link was refused | The person is told to look in any other IT channel this customer has had since the backup, and a link from any channel but a help channel is taken. An id alone records no channel |
| T1 | critical | `review show` named the channel a note would go to now, when the attempt that is open went to another | `show`, the page and every refusal name the channel the attempt went to |
| R3-2, T6 | important | "Nothing of it was sent" was said of an old draft that was posted, of one whose old run may still go on, and of one whose IT note is in Slack | Said only when the records show it; an old draft says to look in the thread first |
| R3-3, T4 | important | When the folder took no write from the moment the reply was out, the person saw one file error and exit 1 | They are told that the reply is in Slack, that the draft is held, and what to run |
| T3 | important | After a mark that failed, a note Slack had refused was said to be "there too", maybe | Said to be not in Slack, and that `review post` sends it after that |
| T5 | important | After a failed mark on the page nothing there worked until it was started again | The page knows its own post has ended and shows the form that frees the draft |
| R3-4 | minor | A note posted by hand in the channel Slack had refused could not be recorded once the channel changed | The channel of now and the one it was meant for are both taken |
| R3-5, T8 | minor | A look that was not needed named a `review clear` that is itself refused | It names the command for the reply that is open, or none |
| R3-6, T7 | minor | The form that frees a draft showed for a rejected one, where it never works, and was missing where it does | It shows exactly when `review clear` frees the draft with nobody having to look |
| R3-7 | minor | An auto post lost its mark at a restore, and when the version before left it cut | Kept in both |

**Left as it is:** on the command line, `review edit` of a rejected draft whose reject was cut names a `clear` that is
refused. Nothing waits on a rejected draft.

What this round found right: 444 kills, one at each write of the changed paths, and four processes writing the send log at
once (1,200 of 1,200 records readable) never sent a message twice when the person answered truthfully in the channel it was
in; in 25 draft states by 8 commands, 103 of 104 commands named in a refusal then worked (the other is T8).
