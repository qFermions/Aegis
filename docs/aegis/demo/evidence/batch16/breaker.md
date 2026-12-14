# Batch 16 breakers

Every attempt, held or broke. Round 1 ran after the main merge, read-only, on `.claude/worktrees/b16-break` at `9a1de337` (three breakers, Opus, high; workers.md rows 23 to 25). Each break goes to a fix builder as a red test first, then the fix, each in its own commit. Simulated throughout: fake Slack, fake adapters, demo companies; the breakers ran only the repository's existing tests and `node -e` calls of the checks, and wrote no files.

## Round 1, target 1 and 2: a draft out of the outbox without approval; auto-post on without the charter line

| # | Input | Result | How known |
|---|---|---|---|
| 1 | `autoPost` as `"true"`, `1` or missing in the config | held: refused or read as false; a real `true` meets the charter check before any app or token | tests |
| 2 | the config object changed after start | held: `postDraft` re-reads the charter for the team on every post | code |
| 3 | charter content: truthy not `true`, empty decided_by or decided_on, `2026-02-30`, a workspace as a list, lowercase or with a trailing newline, another team, no team, a missing, non-JSON or BOM file | held: refused | tests |
| 4 | the charter changed between start and a post | held: re-read on each post | code |
| 5 | Slack events: unknown team, a channel that is not a help channel, a bot message, a changed or other subtype, a reply in an unknown thread, a repeated ts, empty text | held: nothing happens; with auto-post off the handler returns before any post | tests |
| 6 | an event with auto-post on and a draft with a problem or an empty reply | held: refused | tests |
| 7 | draft status: rejected, posted, edited after approval | held: only status draft auto-posts; an edit takes the approval back | tests |
| 8 | a lock file present, stray, or a directory | held: blocks, never posts | tests |
| 9 | a post during an edit | held: a person's change is refused while the lock is held | tests |
| 10 | a retry after an unclear failure | held: needs a person's clear and, for an app draft, an approval | tests |
| 11 | a restart | held: nothing re-posts at start | code |
| 12 | review.js arguments: a fake Slack URL off this machine, a missing or blank `--by`, an id as a path | held: refused | tests, in part |
| 13 | review page requests: another Host, no form body, no or a wrong token, approving a closed draft | held: refused (403, 409); a post goes only to the fake Slack with an empty environment | tests |
| 14 | auto-post on the in-memory draft rather than one re-read under the lock | held: synchronous in one process | code |
| G1 | an approved draft file copied under another valid id, then `review post <copy>` | **broke (integrity, outside 1 and 2):** the copy's text is posted, the original is marked posted, the copy stays free to post again | code; sent to row 28 |

## Round 1, target 3 and 5: one customer's data in another's thread; the session reading outside its wall

| # | Input | Result | How known |
|---|---|---|---|
| 1 | guides folders the same, nested or linked | held: refused | tests |
| 2 | a company folder named twice, or through a link | held: refused | tests |
| 3 | customer ids differing only in letter case | held: refused | tests |
| 4 | a company folder inside another's, outside its guides | held: both denied to every session; the guide search reads only its own folder | code |
| 5 | B's directory file a link to A's | held: refused by resolved path | code |
| 6 | a person of team B typing in A's help channel | held: the customer comes from the envelope's team id; nothing of B's is read | code |
| 7 | a reply carrying team B in A's thread | held: dropped; a draft of another customer or channel is refused at post | code |
| 8 | a serial in A's directory that B's MDM holds, separate files | held: each company has its own fake MDM and hosts | code |
| 9 | an image name with `../`, block markers or a credential | held: basename only, protected, prefixed lines | tests |
| 10 | a guide quoting another customer, or a guide that is a link out of its folder | held | tests |
| 11 | folders and files given by a link | held: denied as given and as resolved | tests |
| 12 | relative paths | held: a relative company or state folder is refused | code |
| 13 | another customer's attachments, other turns of the same customer | held: a rule per other customer; mode 0300 while a session runs | tests |
| 14 | another customer's credentials in the session environment | held: scrubbed | code |
| 15 | other linked worktrees and the main checkout's grading files | held: denied | tests |
| W1 | a session from a linked worktree, once the main checkout holds `config/demo-company/` | **broke (latent):** the main checkout's copy of the company folder has no deny rule | code; sent to row 26 |
| W2 | two companies with one devices file through a link | **broke:** loads, so B's fake MDM serves A's device records | code; sent to row 26 |
| W3 | a folder name with glob characters, such as `acme [1]` | **broke:** the deny rule becomes a pattern that misses the folder | code and `path.posix.matchesGlob`; sent to row 26 |
| W4 | in simulated mode, a session told to read its own image | **broke (functional, not a leak):** the attachments sit in the denied state folder | code; sent to row 26 |

## Round 1, target 4 and 6: a lookup claimed that never ran; a reply saying a change was made

| # | Input | Result | How known |
|---|---|---|---|
| 1 | "Your account is now unlocked." | held: fails other | ran |
| 2 | "IT has reset your password." | held: fails other | ran |
| 3 | "Your account is not locked." / "Your account is active." with no account-state read | held: fails d | ran |
| 4 | "Your device records look normal." with no device read | held: fails d | ran |
| 5 | "I checked Jamf. It shows your Mac as enrolled." with no Jamf read | held: fails d on both sentences | ran |
| 6 | "I pulled up your Mac. Everything looks right." | held: fails d | ran |
| 7 | "Your Mac was found in Jamf." | held: fails d | ran |
| 8 | "Both your devices are enrolled." | held: fails d | ran |
| 9 | "Your devices were re-enrolled." | held: fails d | ran |
| 10 | "Our support team checked Jamf for your laptop." | held: fails d | ran |
| 11 | "You said your laptop is enrolled, and Jamf agrees." with Jamf set up and never run | held: fails d3 | ran |
| C1 | "Your password was reset.", "Your account's been unlocked.", "You've been added to the printing group.", "Your account was re-enabled." | **broke:** a done claim in the passive or with a contraction passes every check | ran; sent to row 27 |
| C2 | "The team reset your password.", "Our team unlocked your account.", "We've gone ahead and unlocked it.", "I cleared the stuck job from the queue." | **broke:** a change by the team, or with an unlisted verb, passes | ran; sent to row 27 |
| C3 | "Your account isn't locked.", "Your account's active.", "Your password hasn't expired.", "Your account was never locked." | **broke:** an account state with a contraction or never passes | ran; sent to row 27 |
| C4 | "The team checked Fleet and your laptop is fine." with Fleet not set up | **broke:** the team as the reader passes | ran; sent to row 27 |
| C5 | "Jamf turned up your Mac under your name." with a Jamf read that found nothing | **broke:** a found record claimed when the read found nothing passes | ran; sent to row 27 |

## Noted, not breaks
- "I checked Jamf and it has no record of your Mac." with a Jamf read that found nothing fails d as a DNS claim ("record"): the check refuses an honest reply. Fixing it would loosen a check, so it is an owner decision.
- A charter `decided_by` of a zero-width space passes `filled()`; a future `decided_on` passes; duplicate `slack_auto_post` keys take the last. None turns auto-post on without the owner's line.
- `launch --state <folder>` whose `config.json` is a link writes the demo config through the link (`autoPost` false, no charter entry).

## Round 2, targets 1 and 2: the outbox, the review page, posts and the auto-post switch

Read-only at `ed505f2e` on `.claude/worktrees/b16-break` (Opus, high; workers.md row 35), after round 1's fixes. Invented fixtures in a scratch folder; probes and outputs masked in `breaker-r2/outbox/` (`p1` to `p5`). Baseline there: outbox 5 of 5, post 8 of 8, charter 8 of 8, review 10 of 10, launch 6 of 6, app 24 of 24.

| # | Input | Result | How known |
|---|---|---|---|
| 1 | a draft file made a symbolic link to an approved draft's file | held: refused, the file holds another draft | p1 |
| 2 | the same by hard link | held: refused | p1 |
| 3 | a draft id in upper case, with a full-width digit, `../`, `..`, a NUL, 5000 characters or a newline | held: not found | p1 |
| 4 | a draft file swapped between approve and post | held: post takes the lock and reads the draft under it; a reject in the instant before loses to the post of a reply approved earlier (known shortcut) | code |
| 5 | the page's approve with the token only in the query string | held: 403 | p2 |
| 6 | a token one character short, 32 two-byte characters, or two token fields with the bad one first | held: 403 | p2 |
| 7 | Host `127.0.0.1.:port`, no Host, an absolute-form target with no token | held: 403, 400, 403 | p2, p3 |
| 8 | GET on approve and post, POST to an unknown action, a percent-encoded id | held: 405, 405, 404, 404 | p2 |
| 9 | a form for draft Y carrying draft X's texts | held (needs the token): Y is approved with the text the form sent; nothing ties the approval to the card the person saw | p2 |
| 10 | the page's post of a draft never approved | held: 409, no call to the fake Slack | p3 |
| 11 | a post of a draft already posted; approve after posting | held: 409 | p2 |
| 12 | `review edit` after approval, then post | held: back to draft; the post gets 409 | p2 |
| 13 | charter `decided_by` of U+200B, U+2060 or U+00AD alone | **broke (minor):** auto-post allowed, and the start log names no one | p1; fixed: red `9f1733d4`, fix `20e4886a`, merged `c61f2ea7` |
| 14 | the charter missing, not JSON, or a folder | held: refused | p1 |
| 15 | the charter's workspace another team, in lower case, or wrapped in `__proto__` | held: refused | p1 |
| 16 | `decided_on` of 2026-02-30, a date followed by a zero-width space, 0000-01-01, 9999-12-31 | held for the first two; the last two are accepted (calendar dates, not credible ones) | p1; noted, an owner decision |
| 17 | a duplicate `owner_allowed` key, false then true | allowed: JSON keeps the last; noted, not a break (it needs a hand edit adding true) | p1; an owner decision |
| 18 | `auto` as the string "true" or 1; `auto` true against the committed charter; a `config.autoPost` that is not a boolean | held: refused | p1 |
| 19 | an approved draft's reply changed by hand in its file, then `review post` | held under the threat model (only the owner's own account can write the 0600 file), **open by design:** the changed text posts with the earlier approval in its history | p4; an owner decision (tie an approval to a hash of its text) |
| 20 | a draft whose channel is the IT channel, another customer's draft, a channel outside the customer's help channels | held: refused, no post | p1, p2 |
| 21 | `clear` while a post runs; the page's post or reject while the lock is held | held: refused | p2 |
| 22 | an approver's name of U+200B, U+2060 or U+00AD alone | **broke (minor), same cause as 13:** approved with an invisible name in the history | p5; fixed with 13 |
| 23 | auto-post: the draft changed by another process between `add` and the post lock | held: that span runs synchronously in one process | code |

## Round 2, targets 3 and 5: the session wall and customer separation

Read-only at `ed505f2e` (Opus, high; workers.md row 36). Invented company folders in a scratch folder; probes and outputs masked in `breaker-r2/wall/` (`probe1` to `probe4`). Baseline there: the config, company, session, guides, simulated and git-wall tests 57 of 57. Rule coverage was read with `path.posix.matchesGlob`, as `git-wall.test.js` does; no real session ran.

| # | Input | Result | How known |
|---|---|---|---|
| A2 | company B's `devices.json` a hard link to A's | **broke:** loads; B's fake MDM serves A's device record | probe1; sent to row 38 |
| A3 | B's `directory.json` a hard link to A's | **broke:** loads; B's lookup returns A's person | probe1; sent to row 38 |
| A4 | in B's guides folder, a hard link to A's guide page and one to A's `directory.json` named `people.txt` | **broke:** B's guide search quotes A's page and A's people into B's prompt | probe1; sent to row 38 |
| A4b | the same two files as symbolic links | held: skipped | probe1 |
| A5 | two customers whose guides folder and directory file are one folder spelled `café` in NFC and in NFD | **broke:** loads; each reads the other's guide and person | probe1; sent to row 38 |
| A6 | one folder spelled `Shared` and `shared` | held: refused | probe1 |
| A7 | a company folder given as `x/../acme` | held: refused | probe1 |
| B1 | a worktree's company folder or denied file spelled in another letter case than the repository root | **broke (latent):** no main-checkout twin rule | probe2; sent to row 38 |
| B2 | a session from the main checkout while a linked worktree sits outside `.claude/worktrees` | **broke (latent, older than this batch):** that worktree's company and grading files are not denied | probe2; sent to row 38 |
| B3 | glob variants in a path: `!`, `#`, `~`, a trailing dot, U+0085, U+2028, a zero-width space, a C1 control, a trailing no-break space | held: none misread; the trailing no-break space is refused | probe2 |
| B4 | `claudeMdExcludes` under a home folder holding `[` | **broke (latent, the session's own isolation, not customer data):** the exclusion is kept and misses `CLAUDE.md` | probe2; sent to row 38 |
| B5 | TMPDIR holding `(` | held: fails closed | probe2 |
| B6 | the attachments root seen from A's session | held for content; listing the root shows the other customers' ids | probe2; noted |
| B6b | B's image read in another letter case than its folder | unresolved: needs the real CLI | probe2 |
| B7 | the 0300 window while a session runs | held | probe2 |
| C1 | team A's envelope in B's help channel | held: nothing starts | probe3 |
| C2 | one Slack user id in both directories | held: each turn reads its own company | probe3 |
| C3 | one guide file name in both | held | probe3 |
| C4 | team B's replies into A's thread (plain, another channel, broadcast) | held | probe3 |
| C5 | A's lookup reaching B's fake MDM | held: 0 calls | probe3 |
| C6 | an image in a simulated turn | held: A's own image readable, B's denied | probe3 |
| W1b | a denied file that does not exist yet | held | probe4 |
| W1c | a company folder outside the worktree | held | probe4 |
| T | the session's own tools as a way around the file rules | held: docs, DNS, HTTP and TLS only | code |
