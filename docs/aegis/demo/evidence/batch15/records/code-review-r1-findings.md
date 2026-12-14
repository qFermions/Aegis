# Batch 15 code review round 1: the findings as reported

Copied by the boss from the session transcript: the ReportFindings call of 2026-12-14T00:04:34.124Z (level xhigh, 7 findings), and each outcome from the call of 2026-12-14T01:17:02.938Z. Text as reported; F1 to F7 follow the order of the call. Review range: `5a45bcca...f3ec39e1` (batch 14 merged into batch 15, then wip/b15-boss), evidence and the lock file left out. F8, known before the review (a false "not auto-posted" log line), is not in this call; its red and green runs are in `code-review-r1/F8/`.

## F1: Device envPrefix and host not checked across customers

- file: `apps/slack/src/config.js:51`; severity: important; category: customer-separation; outcome: fixed
- summary: Two customers can share one MDM's credentials and host, and nothing refuses it. loadConfig refuses many configs that could mix two customers, but it never compares the devices settings (jamf and fleet host and envPrefix) across customers, and it does not check the envPrefix shape when it loads (devices.js checks it only at lookup time). Fix: in loadConfig, refuse two customers with the same envPrefix or the same host (letter case folded) for a vendor, and check PREFIX when the config loads.
- failure scenario: The operator copies customer A's devices block into customer B and forgets to change it. B's lookups then authenticate to A's Jamf with A's credentials (devices.js envFor), and a serial from B's directory that matches a record in A's MDM puts A's device state into B's prompt and draft. This is a customer separation break, which REVIEW.md lists as a project failure.

## F2: thread_broadcast replies from the asker are ignored

- file: `apps/slack/src/app.js:54`; severity: important; category: correctness; outcome: fixed
- summary: An asker's thread reply that is also sent to the channel is dropped without a trace. The handler returns for every subtype except file_share, and Slack sends a reply posted with "Also send to #channel" as subtype thread_broadcast. Fix: accept thread_broadcast as a person's message, like an unmarked one, and add a test that the reply is drafted.
- failure scenario: The asker answers Aegis's one question in the thread and ticks "Also send to channel". The event arrives with subtype thread_broadcast, so createApp makes no thread record, no lookup, no session and no draft. The asker waits, and no reviewer ever sees the message in the outbox.

## F3: clear removes a live post lock and allows a double post

- file: `apps/slack/src/outbox.js:107`; severity: important; category: concurrency; outcome: fixed
- summary: review clear removes the lock of a post that is still running, and the tool's own refusal message tells the person to do exactly that. clearPost accepts any draft whose lock file exists, even with no postUnclear mark, so it cannot tell a cut post from a post in flight. Fix: refuse clear while the draft has no postUnclear mark and the lock is younger than the post timeout, or write the lock's state (posting or unclear) into the file and clear only an unclear one.
- failure scenario: Reviewer 1 runs review post and Slack is slow to answer. Reviewer 2 runs post, gets the EEXIST message ("look in its thread first; only if the reply is not there, run review clear"), sees no reply yet, runs clear, then post. Both posts reach Slack and the asker gets the reply twice, which breaks the one-post guarantee of breaker R2-S1.

## F4: Auto-post ignores a failed IT note post

- file: `apps/slack/src/app.js:123`; severity: nit; category: silent-failure; outcome: fixed
- summary: An auto-posted draft whose IT note failed is marked posted, and nobody is told. postDraft returns noteError instead of throwing once the reply is out. review.js reports it and exits 2, but the auto-post path never reads posted.noteError. Fix: after markPosted, log a warning naming the draft and the IT channel when posted.noteError is set.
- failure scenario: With the owner's charter allowing auto-post, the reply posts but chat.postMessage to the IT channel fails (the bot is not in it). The draft is marked posted, its history holds noteError, no log line is written, and the IT team never gets the note.

## F5: edit and reject run during a post and break markPosted

- file: `apps/slack/src/review.js:75`; severity: nit; category: concurrency; outcome: fixed
- summary: edit, approve and reject never take the post lock, so a second reviewer can change a draft while it is being posted. markPosted then throws and the command reports a failure after the reply went out. Fix: have edit and reject refuse while the draft's lock file exists, or take lockPost for the change.
- failure scenario: Reviewer 1 runs post. During the call, reviewer 2 runs edit, which sets the status back to draft. The reply goes out, then markPosted throws "is draft, not approved". review exits 1 with a message that reads as not posted, the thread record misses the posted reply, and the lock stays until someone runs clear.

## F6: --max-usd NaN disables the demo's total budget cap

- file: `apps/slack/demo/replay.js:35`; severity: nit; category: correctness; outcome: fixed
- summary: A mistyped --max-usd turns off the demo's total budget. Number('abc') is NaN, and spent + SESSION_CAP > NaN is always false, so every thread runs. Fix: refuse a value that is not a finite positive number.
- failure scenario: node apps/slack/demo/replay.js --max-usd 1O (letter O) starts a real model session for every message in threads.json, with no total cap. Only the 1.50 per-session cap stays.

## F7: Turn and time limits copied from ask-aegis can drift

- file: `apps/slack/src/session.js:36`; severity: nit; category: maintainability; outcome: fixed
- summary: The header promises the wall is exactly ask-aegis's, but MAX_TURNS and TIMEOUT_MS are copied numbers (ask-aegis.js:43-44 does not export them). A change there silently leaves the Slack sessions on the old values. Fix: export the two constants from ask-aegis.js and import them here.
- failure scenario: A later batch lowers ask-aegis.js MAX_TURNS to 30 to fix a runaway. Slack sessions keep 40 and the old timeout, so the front door no longer matches the wall its comment and DESIGN.md describe.
