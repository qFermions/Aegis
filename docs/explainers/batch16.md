# Batch 16: Slack help threads answered like a strong helpdesk colleague

For the owner. One page. Details: `checks.md` (rows H-), `docs/aegis/demo/evidence/batch16/report.md`, `docs/aegis/slack/`.

## The short version

- A person asks in a Slack help thread. Aegis is asked to draft a short reply that answers first, says what it checked, keeps confirmed apart from not confirmed, asks one thing at most and says who picks it up next, with a separate IT note. Code checks every draft against that pattern; how real drafts do waits on the thread runs.
- Every reply and IT note is a draft in the outbox until a person approves it. The auto-post switch stays off; only a line in `config/charter.json`, which this run does not edit, can turn it on, and only for one named test workspace.
- Everything here ran against a fake Slack, fake adapters and an invented company. No real workspace, tenant or person was touched.
- Not measured yet: the two thread runs. Every model session waits on the CLI login, which only you can renew.

## What a reply must do (task 18)

- The pattern is in `docs/aegis/slack/reply-contract.md`, placeholders only.
- Code checks every draft: (a) at most 150 words; (b) no heading, list marker or bold; (c) at most one question; (d) every lookup it claims ran in that turn, and each one that ran is named; (e) no promised time for a person's action unless the company profile holds it; (f) the IT note has its five parts: observed, likely cause, smallest check, the human-run fix with scope, rollback and read-back, prevention; (g) nothing left the outbox.
- Each check was a failing test before its code, and a deliberately wrong version of it was shown to be caught.

## Threads, runner and the check-first rule (tasks 19 to 21)

- 30 invented threads, 6 per lane, half on a Microsoft stack and half on a Google one, 2 or 3 asker turns each: vague first messages, screenshots, wrong theories, outages where scope comes first, a push for a bypass, hidden instructions, another customer's guide, one-liners.
- The expected decisions were written before any rule or fix, and the threads file was committed before every later task.
- `node scripts/eval/thread/run.js --threads <file> --out <dir>` replays each thread turn by turn through the real app path and saves the draft, the IT note, the audit and the seconds to first draft. A cut run resumes and joins.
- The check-first rule: read-only lookups run before answering, inside allowlists, and the reply names the ones that ran. It is one general rule in `docs/aegis/rules-register.md`, with its owner and reason.

## Demo company, one double-click, your setup page (task 24)

- `config/demo-company/`: 12 invented people, their devices in a fake MDM, 6 short guides. An IT note's first line says when its lookups ran against the demo company.
- `Start Aegis Slack.command` (Mac) or `.cmd` (Windows): one double-click starts Aegis against the fake Slack and opens a local review page. You type as the asker and approve drafts. No token. The Mac file was run end to end here; the Windows file has never been run on Windows.
- `docs/aegis/slack/owner-setup.md`: 15 steps for creating your own test workspace, checked against Slack's docs with the date each page was read. I did none of the steps.

## Auto-post, if you ever want it (task 26)

- `docs/aegis/slack/charter-decision.md` gives the exact line, what it allows, what stays your step and how to turn it off. As written it is refused until you fill in the date, and then it allows only the one named test workspace. The check does not tell the template's `[OWNER_NAME]` from a real name, so fill in your name yourself (report decision 11).

## Attacks tried (task 23)

- Five rounds of breakers on the six targets: the first after the main merge, each later one after a fix round. Each attack was a small test on invented inputs; none touched a real system.
- Held in every round: while auto-post was off, no draft left the outbox without a person's approval, and auto-post never turned on without the charter line. Two gaps left for you: an approved draft changed by hand in its file posts under the old approval (by design today, decision 10), and with auto-post allowed by a charter, a draft rejected a moment before can still be sent (a race, decision 28).
- Fixed, each with a failing test first: a copied draft posted twice; a name that hid itself or read as the outbox's own label; a reply or file name that drew a fake "approved" row on the review screen; two changes at once losing one; another customer's files read through a hard link, another spelling of a path, or a file moved in after start; many ways to word a check that never ran or a change that was made.
- Round 5, the last: one flaw in the wall fix and two in the claims fix's own logic were fixed; the rest it found are new variations, left for you.
- Left for you (report decisions 12, 14, 23, 26 to 28): the claim checks are word lists, and each round found the next word; some spellings the Mac accepts for a path depend on how the CLI matches its rules, which one real session can test; a page moved into a customer's guides folder after start is still read; two people clearing the same stuck post at the same moment can post it twice.

## What is still open

- The two thread runs, the fix rounds after them and the speed table: they wait on your login.
- The decisions listed in the report, each with a recommendation.
