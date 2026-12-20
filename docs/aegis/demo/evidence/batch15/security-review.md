# Batch 15 security review, round 1

Range: `5a45bcca...f3ec39e1` (batch 15's own changes on top of batch 14's head), captures under docs/aegis/demo/evidence/** and apps/slack/package-lock.json left out. Method of the security-review skill: one finding pass (Opus, high, read-only). No finding reached the filter pass, so none was run. Focus, from the batch 16 brief's security order: the outbox and approval, the auto-post switch, the session wall, customer separation.

No findings.

## Found sound (finding pass, checked by reading)

- Outbox and approval: `post.js:24-29` refuses a draft of another customer, a channel that is not one of the customer's help channels, a draft held after an unclear post, and an unapproved draft unless auto is on, the charter allows it and the draft has no problems. `outbox.js:57-66,71` keeps status changes to draft, approved, rejected, posted with who and when; an edit takes the approval back. `outbox.js:114-119` marks a draft posted only from approved (or after an auto post). `review.js:88-94` takes the lock before reading the draft. Every posting client is built with `NO_RETRY`.
- The auto-post switch: `config.js:61,95` reads autoPost as a boolean only; `app.js:41` and `main.js:20` refuse to start with it on unless `charter.js:26-38` allows it (owner_allowed exactly true, decided_by filled, decided_on a real date; a missing or broken file refuses); `post.js:27` checks the charter again on every unapproved post. config/charter.json holds owner_allowed false.
- The session wall: `session.js:160-163` adds the state folder, every customer's guides folder and every other customer's attachment folder to the denied folders, and every directory file and the config file as denied files (`denyFiles`); the customer's own attachment folder is mode 0300 while a session runs (closeToListing); the environment is scrubbed by ask-aegis's sessionEnv.
- Customer separation: the customer is the one whose team id the event envelope carries (`app.js`, `config.js` customerForTeam); a thread key holds team, channel and root ts; `identity.js:24` takes only a Slack user id shaped key, so message text cannot choose whose record is read; `devices.js:66-70,96` builds one client per customer and vendor that sees only that customer's host and prefixed credentials; `guides.js:48` follows no link out of the customer's own folder.
- Secrets and injection: `attachments.js:66-74` sends the bot token only to the Slack file host of the API the app talks to, with redirects refused; `post.js:13` escapes &, < and > so drafted text pings nobody; `review.js:30` takes a fake Slack only on a loopback address and never sends the token there.

## Below the bar (seen, not reported)

- Two reviewers acting on one draft at once, and a doubly delivered event making two drafts: race conditions needing a person's timing; the code review round 1 took the review ones up (F3, F5).
- Customer B's random turn folder names: not guessable, and the folder is closed to listing.
- Letter case of denied paths on macOS: pre-existing in the shared wall.
- An envPrefix shared by two customers is not refused: an operator's config mistake. The code review round 1 reported it as F1 (important); its fix is on wip/b15-cr1.

## Not read

claims.js's logic (three breaker rounds cover it), the fakes, the tests, the e2e and the demo.
