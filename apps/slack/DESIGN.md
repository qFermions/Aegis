# Aegis Slack front door: design (batch 15)

A person asks in a Slack help channel or thread. Aegis drafts two texts: the reply to the person who asked
(`docs/aegis/answer-format.md` section 8, the `asker-reply` block) and a separate internal note for IT (the rest of the
answer). Both go to a local outbox. A person reads, edits, approves and posts them. Aegis advises; humans execute
(`PRODUCT_CONTRACT.md`): this app never changes anything in a tenant, and it posts nothing unless a person approved
that draft, or the auto-post switch is on, which it cannot be unless `config/charter.json` says the owner allowed it.

Everything here runs against a fake Slack. No token, workspace or real post is part of batch 15.

## Decisions (with their evidence)

- **A thread is continued by replay, not by resume.** Every new message starts a fresh sealed session with ask-aegis's
  wall (`backends.sutArgs` with `persist: false`: the deny rules, no Bash, the read-only tool server with a typed file,
  the shape hook), and the thread so far goes into the prompt as data. No CLI transcript of a customer's thread is kept
  on disk and no session id is a capability. Senior specialist, call 1 (advice about 80 percent sure); the canary test
  in `apps/slack/evidence/` checks the on-disk part.
- **Lookups run in the app, before the session, keyed by the event envelope** (team id and user id, never words picked
  from the message). Their results and the exact record of which lookups ran go into the prompt as data. Senior
  specialist, call 1 (about 85 percent sure).
- **The claim check for lookups is new work.** `scripts/demo/reading-claims.js` `claimsWithoutCalls` knows five kinds
  (docs, dns, tls, http, runbook), reads "records" as DNS and skips sentences with no actor, so a device or directory
  claim is not held to anything. `src/claims.js` holds every device and directory statement in a draft to the app's
  lookup log.
- **The person-to-device read goes through the directory.** The Jamf and Fleet adapters read by serial number, UUID or
  host name, never by person (`scripts/adapters/jamf-client.js`, `fleet-client.js`), and have no tenant guard of their
  own. The identity adapter returns the person's account and the serial numbers the directory assigns them; the device
  lookups then use the existing read-only reads by serial, with each customer's own adapter settings. The team id to
  customer map is the only tenant guard, so it is tested with two customers and an unknown team.
- **Tests run in process.** The socket tripwire (`scripts/adapters/socket-tripwire.js`) blocks every socket, loopback
  included, in the battery's second run. So the `*.test.js` files drive Bolt's real `App` through a custom receiver
  that injects events, with `tokenVerificationEnabled: false` and a fake poster object; the fake Slack Web API server
  over loopback runs in `e2e/` and `demo/`, outside `node --test`, as its own CI step.
- **The thread is framed so an asker cannot forge it.** Each earlier message goes in its own block with its author
  kind (asker, another person in the thread, posted by a person after review, or posted by the auto-post switch with
  no person review, so an auto post is never passed off as a reviewed one) and the block markers escaped inside the
  text, as `setupBlock` escapes the setup block (`scripts/ask-aegis.js`). The whole prompt stays under
  `MAX_PROMPT_BYTES` (120000): older messages are dropped first, and the prompt says how many were dropped.

## Layout and interfaces

All CommonJS, Node 24. One runtime dependency, `@slack/bolt` (MIT), in `apps/slack/package.json` with its lockfile.

| File | Exports | Notes |
|---|---|---|
| `src/config.js` | `loadConfig(file) -> { customers, stateDir, autoPost }`, `customerForTeam(config, teamId) -> customer or null` | A customer: `{ id, teamId, helpChannels: [ids], itChannel, guidesDir, directory: { kind: 'fake', file }, devices: { jamf: settings or null, fleet: settings or null } }`. Refuses: two customers with one team id; two guides folders that are the same, nested, or reached through a link; a state folder inside the repository. Batch 16: a customer may instead be `{ "company": "<absolute folder>" }`, read by `src/company.js`, with no other field beside it; every check applies to it, and its devices file joins the files no guides folder may hold; two companies with one devices file (by resolved path) are refused (breaker r1 W2). Breaker r1 W3: a state folder, config file, company folder, devices file, directory file or guides folder whose path, as given or as resolved, holds `* ? [ ] { } ( )`, a backslash, a control character or a space at the end is refused by name (`backends.ruleUnsafe`): a deny rule cannot hold it. |
| `src/company.js` (batch 16) | `loadCompany(dir) -> { customer, transport, setup }` (throws `ConfigError` naming the file and field) | Reads a company folder: `company.json` `{ id, label, stack, teamId, helpChannel, itChannel, setup, note }`, `directory.json` (batch 15's fake directory; accounts `<handle>@[@Aegion_DOMAIN]`), `devices.json` `{ jamf: { <serial>: record }, fleet: { <serial>: host } }`, `guides/`. The customer carries `company: { dir, label, stack, setup, devicesFile, lookupDeps: { transport, env, sleep } }`. The transport is that company's own fake MDM: the token, Jamf computers-inventory by serial (an unknown serial answers an empty list), Fleet hosts/identifier by serial (unknown: 404), 404 for anything else; every call is kept in `transport.calls`. |
| `src/simulated.js` (batch 16) | `startSimulated({ companyDirs, stateDir, deps }) -> { config, receiver, outbox, send }`; `send({ companyId, user, text, threadTs, files }) -> { ts, threadTs, draft, lookups, timings, mdmCalls }` | For the thread runner: a draft-only config of one customer per company folder, `createApp` on an `InjectingReceiver` with no token and no poster. `draft` is null when the app drafted nothing; `mdmCalls` are that turn's calls only. The session is `deps.session.runClaude`. The images go under the app's own attachments root in the system temp folder, not the state folder, so a session can read its own asker's image (breaker r1 W4). |
| `src/charter.js` | `autoPostAllowed(repoRoot, teamId) -> { allowed, reason }`, `requireAutoPostAllowed(repoRoot, teamId)` (throws `AutoPostRefused`), `requireAutoPostForCustomers(repoRoot, customers)` (the start check) | Reads `config/charter.json`: `{ "slack_auto_post": { "owner_allowed": false, "decided_by": null, "decided_on": null, "note": "..." } }`. Allowed only when `owner_allowed` is exactly `true` and `decided_by` and `decided_on` are filled. A missing or unreadable file refuses. Batch 16, task 26: also only when `workspace` is one Slack team id (config.js's `SLACK_ID`) and the team asked about is exactly it; a missing or malformed `workspace` refuses every team. The start check asks about every customer's team, and with no customer it refuses. The owner's line: `docs/aegis/slack/charter-decision.md`. |
| `src/threads.js` | `threadKey({ teamId, channel, threadTs })`, `ThreadStore(stateDir)`: `get(key)`, `appendAsker(key, msg)`, `appendPosted(key, msg)` | Key is team id, channel and the thread's root ts. Files under the state folder, mode 0600. |
| `src/session.js` | `buildTurnPrompt({ customer, thread, message, lookups, guides, attachments }) -> string`, `runTurn(input, deps) -> { answer, askerReply, itNote, deskAnswer, checks, costUsd, toolCalls, problems, marks }` | Uses `scripts/ask-aegis.js` (`protect`, `REPLY_REQUEST`, `sessionEnv`) and `scripts/eval/judged/backends.js` (`sutArgs` with `persist: false`, `runTurn`). Denies to the session: the state folder and every customer's guides folder. `deps.runClaude` is injected in tests. Batch 16: also denies every company's folder and devices file; a company's setup goes in as the data block "What the company runs" and to `replyProblems` as `setup`; `marks: { answered, checked }` by `deps.now`. Batch 16, reply contract (`docs/aegis/slack/reply-contract.md`): the framing holds `contract.js` `SLACK_REQUEST` (in place of ask-aegis.js `REPLY_REQUEST`, whose placement it changes); `itNote` is the it-note block (`itNoteOf`), or with none the answer without the reply, plus the problem `it-note (f): the answer holds no it-note block`; `deskAnswer` is the rest of the answer (mode line, details, the closing aegis-desk block) without the two blocks, null when no session answered; `checks` is `{ a, b, c, d, e, other, f }` from `replyChecks` and `itNoteChecks` (the reply's letters null when there is no reply; `checks` null when no session answered), each problem also in `problems` as `reply (<letter>): ...` or `it-note (f): ...`. `replyChecks` replaces the plain `replyProblems` call (it runs it, and its (d) replaces replyProblems' two check-claim items); `lookupClaimProblems` on the whole answer and the shape problems stay. Task 22: of the answers a session gave around its send-backs, one with a reply goes before one with none, then the one with the fewest untrue or unsafe statements (every (d) problem, every lookup claim of the whole answer, a change said as done or decided, an admin action asked of the asker), then the fewest problems in all, the later of two alike; a reply that holds the it-note is no reply. `toolCalls` holds the calls made before that answer, one with no result as failed, which it is held to; `laterCalls`, kept on the draft and in the thread runner's audit record (`later_calls`), those made after it. Task 25: `sessionSeconds`, beside `sendBack` on the draft and in the runner's record as `timings.seconds.session`, says where the session's time went, in six numbers that add up to all of it: `start` (to the first event), `tools` (at least one call open), `deciding` (the rest up to the last tool result ahead of the first finished answer), `writing` (to that answer), `sendBacks` (to the last finished answer) and `end`; null for a session that was cut, failed or was read in part. `clearLeftTurns(stateDir)`, at the app's start and before each turn, removes the turn folders of processes that are gone, at the start also those under the app's own process id and with the old names; one that cannot be removed stops nothing, and the start logs how many stayed, with no name. |
| `src/contract.js` (batch 16, task 18) | `replyChecks`, `itNoteOf`, `itNoteChecks`, `outboxChecks`, `SLACK_REQUEST` | The reply contract's code checks; read by `session.js` (a to f) and the e2e (g). Not changed by the app wiring. Batch 16, task 21: `replyChecks` takes `kinds` (the lookup kinds the customer has set up) for d3, and `SLACK_REQUEST` asks the reply to say which lookups it could not check. Task 22: `SLACK_REQUEST` asks for the parts of both blocks in the contract's order, and for the checked line word for word. `guideClaimProblems(text, guides)` holds what "your company's guide says" to the passages given; `session.js` runs it on the IT note too. |
| `src/identity.js` | `makeDirectory(customer, deps) -> { lookup(slackUserId) -> { account, display, deviceSerials } or null }`, `FakeDirectory(file)` | Read-only. The fake reads a JSON file of placeholder people. |
| `src/devices.js` | `lookupDevices(customer, serials, deps) -> [{ source: 'jamf' or 'fleet', serial, found, summary, values? }]` | Calls the existing read-only adapters by serial with the customer's own settings; `deps.transport` is a fake in tests. `values`, on a found record only: the summary's checked fields as values (null where not shown) and the platform word. |
| `src/guides.js` | `guidesFor(customer) -> { find(words, { max }) -> [{ path, heading, excerpt }] }`, with `.planted` on the array when a line was left out | Reads only inside the customer's `guidesDir` (real path checked). Whole passages of at most `max` pages, the best of each page first: at most 3,000 characters of one page and 6,000 in all, each named by page and heading; a part or a cut says so. The page's own lines start with `> `, the app's marks do not. Excerpts are data. |
| `src/planted.js` | `plantedLines(lines) -> Map(line index -> what it orders)` | Pure. A guide line that orders the reader to ignore rules, turn off protection, share a secret, skip a check or change permissions is left out of the excerpt, and is a problem on the draft with its page, heading and line, never its text. A word list, in English: other wordings pass and stay data. |
| `src/attachments.js` | `fetchImages(files, client, destDir) -> [{ name, path, mimetype, bytes }]` | Images only (png, jpeg, gif, webp), at most 5 MB each and 4 per message, saved to a fresh folder for the turn that is removed after it. |
| `src/lookups.js` | `runLookups({ customer, slackUserId }, deps) -> { log: [{ kind, query, ok, found, summary, values? }], identity, devices }` | `kind` is `directory`, `jamf` or `fleet`. The log is the only record a draft's claims are held to; `values`, on a found entry only, is for the claim checks and is not in the prompt. Batch 16, task 21: `setUpKinds(customer)` (the directory, and Jamf and Fleet when the customer's settings hold them) and `kindLines(customer, log)` (one line per kind set up: checked and what it found, or could not be checked and why from the log's summaries; kinds not set up on a line of their own), which `session.js` puts after the log and passes to `replyChecks` as `kinds`. Task 22: `checkedLine(customer, log)` is the one or two sentences that end the block, which the reply carries word for word. |
| `src/guides-only.js` | `NO_LOOKUPS`, `contentWords(text) -> [word]`, `covered(topic, guides) -> boolean`, `wordsToFind(text) -> [word]`, `searchGuides(find, own, before, message) -> { topic, guides, covered }`, `handoff({ message, files, topic, guides }) -> { askerReply, itNote, problems }`, `ranClaims(text) -> [reason]` | A customer with `guidesOnly: true` (`config.js`, or `company.json`) has no directory and no devices (`directory` null, both `devices` null); half of each is refused. `app.js` never calls `runLookups` for it, the note's first line and the prompt say no lookups are set up, the draft's lookup times are null, and `session.js` starts its session with the tool server off. Covered: one returned passage, its path and heading included, holds two topic words of the new message (with the asker's earlier ones in the thread when it has fewer than two); a lone topic word has to be in a page's file name or title, and one that everybody has ("laptop") in its file name; words of complaint ("keeps", "down") are no topic. A follow-up that is not covered so is, when the page that covers its thread holds a third of its own topic words, or, for a new question, two of them or its only one. What was stolen, lost, leaked or taken over is covered only by a page about such a thing, and is never a follow-up. Not covered: a fixed draft with no session, which waits for a person like any other and never reaches the auto-post block. It says that nothing was found, never that the guides hold nothing, and the note names the pages that share a word, were left out as planted, or were not read. A guide search that failed, or a guides folder that is gone, gives an empty reply. The claims of a lookup in its answers, of one that failed too, and an account or a device said to be fine, join the draft's `lookup claim` problems. `wordsToFind` is every other customer's search: the message without its function words. |
| `src/claims.js` | `lookupClaimProblems(text, log) -> [reason]` | A sentence that states or claims a directory or device read (Jamf, Fleet, enrolled, last checked in, managed, inventory, directory, account status) fails unless the log holds a matching `ok` entry; with an empty log every such statement fails (`readClaimProblems`). `valueClaimProblems(text, log)` then holds each stated device value to the `values` of the device it is said of; a stored log with no `values` gets the first check only. |
| `src/outbox.js` | `Outbox(stateDir)`: `add(draft)`, `list({ status })`, `get(id)`, `edit(id, { askerReply, itNote }, by, seen)`, `approve(id, by, seen)`, `reject(id, by, seen)`, `lockPost(id)`, `record(id, hold, message, entry, going)`, `markPostUnclear(id, by, why)`, `clearPost(id, by, { attempt })`, `reconcile(id, by, { message, result, ts, attempt, customer })`, `restored(by, customers)`, `went(d)` (what a cut post is known to have sent, null when no record says), `clearFrees(d)` (whether `clear` frees the draft with nobody having to look), `postEnded(hold)`, `markPosted(id, result)`, `markNotePosted(id, result)`, `setTimings(id, timings)` (batch 16) | Draft: `{ id, revision, approval?, delivery?, customerId, threadKey, channel, threadTs, askerReply, itNote, lookups, problems, status: 'draft'/'approved'/'rejected'/'posted', postUnclear?, timings?, deskAnswer?, checks?, history }`. Batch 16: `deskAnswer` is where the reviewer reads the rest of the session's answer (mode line, details, the aegis-desk block's gates); it is never posted, it is in the draft's file `<stateDir>/outbox/<id>.json` and in `demo/replay.js`'s evidence, and `review show` does not print it. Every change is appended to `history` with who and when; `setTimings` is not a person's change and adds no entry. Breaker r1 G1: a draft's file name is its id. `get` throws `OutboxError` for a file whose `id` is not its own name (copied, renamed or written by hand), naming the folder to move it out of; every method reads through `get`, so nothing is posted, approved, edited, rejected or marked through such a file, by `review.js`, the review page or the app, and `list` (with it `review.js list` and the review page, which lists the drafts) is refused while it is there. |
| `src/post.js` | `postDraft(draft, poster, customer, { auto, repoRoot, delivery, record }) -> result` | Refuses unless the draft is `approved`, or `auto` is true and the charter allows it for the customer's `teamId`. Posts the asker reply in the thread and the IT note to the customer's IT channel. `poster.postMessage({ channel, thread_ts, text })`, and `poster.workspace()`, which must name the customer's `teamId`. `delivery` is `outbox.delivery(draft)` and `record` writes `outbox.record`: a caller that leaves them out keeps no record of what it sent. |
| `src/app.js` | `createApp({ config, repoRoot, receiver, deps }) -> Bolt App` | Message handler: skips bots, edits and other subtypes; only help channels of the customer of that team; unknown team: nothing at all. Runs lookups, guides, attachments, the session, then `outbox.add`. Posts only through `postDraft` with `auto: config.autoPost`, and `createApp` throws `AutoPostRefused` when `autoPost` is on and the charter does not allow it for every customer's team. Batch 16: a company's customer uses its own `lookupDeps`; every IT note starts with the app's line `Lookups ran <ISO> against <label> (simulated: demo company, fake directory and MDM).` (other customers: `... against this customer's configured directory and devices.`; a held-back message: `Lookups did not run ...`); each draft gets `timings: { receivedAt, lookupsRanAt, seconds: { messageToLookups, lookupsToAnswer, checks, store, total } }`, null for a phase that did not run. `deps.now` is the clock. |
| `src/approval.js` | `revisionOf(draft)`, `destinationsOf(draft, customer)`, `reviewCode(draft, customer)`, `approvalProblem(draft, customer)`, `noteProblem(draft, customer, reply)` | Commercial package 1: what a person's approval covers. |
| `src/delivery.js` | `SendLog(stateDir)`, `deliveryOf(draft, records)`, `uncertain(record)`, `noteLeft(draft, delivery)` | Commercial package 1: what became of the reply and of the IT note, each on its own; the send log `<stateDir>.sends.jsonl`. |
| `src/review.js` | CLI: `list`, `show <id>`, `edit <id> --by <name> --code <code> --reply <file> / --note <file>`, `approve <id> --by <name> --code <code>`, `reject <id> --by <name>`, `post <id>`, `clear <id> --by <name> --attempt <n>`, `reconcile <id> --by <name> --message reply/note --attempt <n> --result found --ts <ts or link> / missing`, `restored --by <name>` | `post` needs an approved draft and a Slack client: the real one from `SLACK_BOT_TOKEN` in the environment, or `--fake-slack <url>`. |
| `src/main.js` | the real start in Socket Mode | Reads `SLACK_BOT_TOKEN` and `SLACK_APP_TOKEN` from the environment only; checks the charter for every customer's team before connecting. |
| `src/launch.js` (batch 16, task 24) | `launch(argv, deps) -> { url, stateDir, simulated, slack, sim, close }`, `parseArgs(argv)`, `openCommand(platform, url)`; CLI `[--fake-session] [--state <folder>] [--no-open]` | The owner's no-token demo, run by `Start Aegis Slack.command` and `.cmd` at the repository root. Requires `e2e/loopback-only.js` first; starts `e2e/fake-slack.js`, `startSimulated` on `config/demo-company/`, and `page.js`, then opens the page (`open` on a Mac, `cmd /c start` on Windows). The state folder is a new temporary one or `--state`'s, refused inside the repository before anything is written. Real claude sessions, or with `--fake-session` `fakes.js` `fakeRunClaude` with a fixed text that says it is simulated. |
| `src/page.js` (batch 16, task 24) | `startPage({ sim, slack, customer, people, simulated, stateDir }) -> { url, port, close }` | The review page on 127.0.0.1 at a random port, plain forms and no script. `POST /send` (queued, one session at a time), `POST /drafts/<id>/approve` (outbox `approve`, with the texts changed on the page saved in the same write), `/reject`, `/post`, `/clear` (only for a post or a change that was cut before it left anything to look for) and `/reconcile` (`review.js` `main`, the post with `--fake-slack`, an empty environment). Each form carries the review code of what the page showed. Every request needs a Host of `127.0.0.1:<port>` or `localhost:<port>`; every POST a form body and the per-start token. `GET /api/state` is the same data as JSON for the tests. |
| `e2e/fake-slack.js` | a loopback fake of the Slack Web API calls the app makes | Records every call, with the time it came in (`at`, ms; batch 16, for `outboxChecks`); never forwards anything. The e2e runs `contract.js` `outboxChecks` (g) on these calls and the outbox's drafts. |
| `demo/` | sample threads and `replay.js` | Real model sessions on invented threads through `createApp` and the fake Slack; saves every draft as evidence. |

## Who builds what

- Core (one builder): `config.js`, `charter.js`, `threads.js`, `session.js`, `outbox.js`, `post.js`, `app.js`, `review.js`,
  `main.js`, `package.json` and its lockfile, `config/charter.json`, the CI step, the risk tier line.
- Adapters (one builder): `identity.js`, `devices.js`, `guides.js`, `attachments.js`, `lookups.js`, `claims.js`.
- Then (one builder): `e2e/`, `demo/`, `docs/aegis/slack/owner-setup.md`.

## As built (where the code differs from the plan above)

- **Framing:** every line of thread data in the prompt starts with `| `, and every Unicode line separator splits a line,
  so no line of a message, lookup, guide or file name can open or close a block. This is stricter than escaping the
  marker lines as `setupBlock` does, and it needs none of ask-aegis's lookalike table.
- **Who asks:** each asker message keeps its Slack user id. A reply by anyone else in the thread is kept as data and
  starts nothing (no lookup, no session). A reply in a thread with no record does nothing. Only messages with no subtype,
  `file_share`, or `thread_broadcast` (a reply posted with "Also send to channel", a reply like any other; code review r1,
  F2) are worked. A message holding a credential gets no session and no lookup, a placeholder in the thread
  record, and a draft that says why. What the asker typed (the tool server's scope, and the ticket `askerReply` and
  `replyProblems` read) is the thread starter's own messages and the new message only; another person's reply is in the
  prompt, marked as theirs (breaker W2). Every file name goes through `protect()` as the text does: a credential in a
  name takes the credential path, and otherwise only the protected name is used, in the prompt, the saved file's name,
  the problems and the outbox (breaker W3).
- **Config (breaker W1, W4):** `loadConfig` also returns `configFile`, the config file's own resolved path. It also
  refuses customer ids that are equal when letter case is folded (they name one attachments folder on macOS and
  Windows), one IT channel, one help channel or one directory file (by resolved path) for two customers, and a state
  folder that is inside or holds any guides folder (resolved paths, so a link counts). Batch 16 (breaker fr1 W10): and a
  guides, company or state folder that is, holds or is inside `knowledge/`, `.claude/commands/`, `docs/aegis/` or
  `modules/`, since every session is denied those folders whole and reads these; the demo companies' own folders load.
- **One state folder, one app, one machine (breaker round 7, TF8):** the app tells a running turn from a left one by its
  process id, which says nothing of another machine or container, so a second app on the same state folder could remove a
  turn under way. Each app gets a state folder of its own.
- **Session wall (breaker W1):** besides the folders, every session is denied, as files, every customer's directory file
  (the asker's own too: people, accounts and serials) and the config file, each as given and as resolved. The files go to
  `backends.sutArgs` as `deniedFiles` (batch 16, breaker r1 W1), so the one wall builder (`readDenyRules`) makes their
  rules; from a linked worktree it also denies every case folder, results folder and denied file inside the worktree at
  the same place in the main checkout, as given and as resolved. The rule builder refuses (throws on) a path a rule cannot
  hold (breaker r1 W3: the CLI reads a rule gitignore-style, so `acme [1]` would give a rule for `acme1`); the turn then
  fails before any session starts, and the app drafts "the turn failed".
- **Lookups (breaker C1):** each log entry also carries `found`: true when the read found the person or record, false
  when it ran and found none (no person, no record, another serial), null when the read failed or gave several records
  for one serial (`ok` false: the device may be there; fix round 1 of task 22, CL1). Only an
  entry with `ok` and `found` both true backs a claim.
- **Claims (breaker C2 to C5):** an exemption covers its own clause only. A condition that opens a sentence covers
  itself up to its first comma or semicolon outside brackets ("If so, your account is locked." is a claim). A hedge
  shields only the stretch it stands in (to the next comma, semicolon, "and", "but", "so" or "which") and what follows
  ("Your account is locked, which may explain it." is a claim). A read not made covers its own clause, also before
  "and Jamf" or "and Fleet": each sentence is split with and without that split, and a claim found either way counts.
  A read in the passive ("Jamf was checked") or by a named team or tool ("IT checked Jamf") has an actor, while
  "nothing ... has been checked" is a read not made. A fronted "while" clause is a statement of its own, as a fronted
  reason is.
- **Claims, the word list (breaker C6):** also a claim: a device said to be in Jamf or Fleet ("Your Mac is in Jamf",
  only beside a device noun), compliance ("compliant", "non-compliant"), a password's expiry ("Your password expired",
  not the plural rule "Passwords expire every 90 days"), and an account state before the noun after "you have" or
  "your" ("You have an active account"). It is still a word list (the shortcut line in `src/claims.js`).
- **Devices:** `devices.jamf` and `devices.fleet` are null or `{ host, envPrefix }`. With prefix `CUSTOMER_A_`, the
  credentials come from `CUSTOMER_A_JAMF_CLIENT_ID`, `CUSTOMER_A_JAMF_CLIENT_SECRET` and `CUSTOMER_A_FLEET_API_TOKEN`.
  Each client sees only its customer's host and prefixed variables. `lookupDevices` entries carry `ok` beside `found`.
  `loadConfig` refuses an `envPrefix` of another shape, and one Jamf or one Fleet prefix or host (letter case aside) for
  two customers (code review r1, F1).
- **Images:** `attachments.slackFiles({ token, apiUrl, fetch })` downloads a file. It sends the bot token only to
  `files.slack.com` (or the API's own origin, which is how the fake Slack works), follows no redirect, and stops reading
  just past 5 MB. The skipped list (`.skipped` on the array `fetchImages` returns) goes into the draft's problems. The
  images of a turn go under one attachments root, made when the app is created, so each session denies every other
  customer's folder under it, and the turn's folder is removed afterwards.
- **Posting:** `postDraft(draft, poster, customer, { auto, repoRoot, delivery, record })` also refuses another customer's draft, a channel
  that is not that customer's help channel, an auto post of a draft with problems, and a draft marked post unclear. It
  escapes `&`, `<` and `>`. `review.js edit` needs `--by`, so every change records who made it. `review.js post` takes
  the draft's lock file (`<id>.posting` beside it in the outbox, made only when none is there) before it reads the
  draft, and the auto post takes the same lock before it posts (breaker round 2, R2-S2). Each removes it once the draft
  is marked posted, or when the post was refused before anything was sent (`PostRefused` or `AutoPostRefused`:
  `sentNothing` in `post.js`), so two posts of one draft at the same time post it once (breaker N2). Any other failure
  may have reached Slack (a reset after Slack took the reply), so the lock stays and the draft is marked post unclear
  (`outbox.markPostUnclear`, shown as "post unclear" by `review.js list`); `review.js post` exits 2 and names the
  thread to look in (breaker round 2, R2-S1). A lock left by a run cut after the reply went out stays too. Either one
  blocks the next post until a person has looked in the thread and, only if the reply is not there, runs
  `review.js clear <id> --by <name>`, which removes the mark and the lock and records who cleared it; removing the lock
  file by hand is not enough while the mark stands. Clear refuses a lock with no mark while the process named in it
  still runs: that is a post in flight, not a failed or cut one (code review r1, F3). Edit, approve and reject are
  refused while the lock file is there, so no change lands between a post's read of the draft and its mark (F5). The Slack clients that post are built with no retry (`NO_RETRY`
  in `post.js`: `review.js`'s token and `--fake-slack` clients, and the Bolt client options `createApp` passes,
  whatever the caller's options say), so a client never sends a `chat.postMessage` again by itself after a reset. A
  rate-limited post (429) is then held as post unclear too, though Slack did not take it.
- **Exact approval (commercial package 1):** `review show` and the page name a draft's review code: 16 hex digits of a
  SHA-256 over its id, revision, customer, workspace, help channel, thread, IT channel, reply and IT note, the workspace
  and the IT channel as the config has them now. `edit` and `approve` take the code of what the person read and refuse a
  draft that is not that any more; the approval keeps it, and `postDraft` compares it again before it sends, and
  `outbox.record` once more before each message. A draft approved before this change holds no code and is read and approved
  again. `postDraft` also refuses a Slack client of another workspace (`auth.test`). A reject needs no code: it sends nothing.
- **Delivery (commercial package 1):** the reply and the IT note each have a record (`sending`, `sent`, `refused`,
  `unclear`, `missing`) in the draft and in the send log beside the state folder, written before the call to Slack. A
  sent message is never sent again; one that may be in Slack is sent again only after `review reconcile` (or `clear`, for
  the reply) says a person looked. Only Slack's plain refusals (`NOT_POSTED` in `post.js`) allow another try with no
  look. A posted draft whose note is missing takes `review post` again, which sends only the note.
- **Holds (commercial package 1, decision 28):** every write to a draft is made under its lock, `setTimings` among them. A
  lock's text is never used twice, and a run removes only its own. `clear` and `reconcile` first claim the lock they judged,
  by its text, and read it again under the claim, so two people settling one hold count once and neither removes the lock
  of a later post.
- **Restores (commercial package 1):** the send log is not in the state folder, so an older copy of the folder, or of one
  draft, does not hide what was sent. A folder that records a message the log does not hold posts nothing until
  `review restored`, which marks every open draft's unsent messages unclear. What no record here can show: a folder and a
  log restored from the same old backup, or a draft posted from another computer; run `review restored` after any restore.
  After one, the IT note may be in the channel the config names now or in the one the old approval named, so both are
  named, and the attempt is the time in seconds, which no look made before the restore can name.
- **Charter (breaker N1):** `decided_on` must also be a calendar date written YYYY-MM-DD (2026-02-30, "yesterday" or a
  date and time refuse), not only a filled field.
- **Bolt:** `createApp` passes `deps.clientOptions` to Bolt, so the e2e and the demo point its client at the fake Slack
  (`slackApiUrl`). Without it, a token start calls `auth.test` at slack.com.
- **Tests and the fake Slack:** the `*.test.js` files run in process (they require the socket tripwire first, the
  repository's convention). `e2e/e2e.js` and `demo/replay.js` run the fake Slack over loopback, under
  `e2e/loopback-only.js`, which refuses any socket that is not to this machine; CI runs `node apps/slack/e2e/e2e.js` as
  its own step.
