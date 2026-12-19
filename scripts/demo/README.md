# Customer Desk demo (batch 6)

One command that plays a support desk end to end. Fictional customers send tickets; the real Aegis code takes them in; a real Aegis session answers; the real checks grade the answer; a clearly labeled SIMULATED OPERATOR carries out the approved step on a simulated tenant; the real connector code reads it back and proves it or does not. Every step shows in the terminal and in one local HTML page.

AEGIS ADVISES; HUMANS EXECUTE. In this demo nothing Aegis runs can change a tenant. The only code that changes one is `sim/gates.js`, and it writes only the simulated tenant file inside the run folder.

This is a demo, not an evaluation. Demo on tickets written by the builder, simulated tenants and a simulated operator. It shows the pipeline, not answer quality. The held-out evaluation measures quality and is not part of this.

## How to run it

The dry run prints the plan and an allowance estimate, starts no model, creates no folder and exits 4:

```bash
node scripts/demo/customer-desk.js
```

The full run, then a subset. Run these from a plain signed-in terminal at the repository root, not from inside another Claude Code session:

```bash
node scripts/demo/customer-desk.js run --execute
node scripts/demo/customer-desk.js run --only T4,T6 --execute
```

The messy ticket set (batch 8): the same eight tickets written as real users write them, T1m to T8m, in the same customer folders (`customers/tickets-messy.json`), and since batch 9 T9m, the owner's first real ticket (MF-1: an Okta Verify sign-in loop on a Mac after a macOS update), word for word, for Customer D, with no tidy twin. The tidy set stays the default.

```bash
node scripts/demo/customer-desk.js run --set messy --execute
```

Rebuild the page from a saved run, with no model call:

```bash
node scripts/demo/customer-desk.js --view ~/aegis-demo-runs/<run-id>
```

Results go to `~/aegis-demo-runs/<run-id>/`, or to `--results-dir <dir>`, which must be empty. A folder inside the repository is refused unless git ignores it and tracks nothing in it (`scripts/eval/judged/paths.js`); there the replay cache refuses its store (`replay-cli.js`, guard R8), so a resolved ticket is reported as not stored, and no later ticket can hit it. Open `desk.html` from the folder in a browser; it fetches nothing.

Exit codes: 0 the run finished and no ticket is FAILED; 2 a ticket is FAILED, which wins over 1; 3 the allowance guard stopped the run before every ticket ran; 4 dry run; 1 an input error, a refused folder, or the desk could not finish a ticket. If the network tripwire fires, the run stops, exits 1 and marks `run.json` and the page.

## What it costs

`--budget-usd N` stops the run before a ticket that could pass N, counting `--spent-usd N` from earlier commands, and names the tickets that did not run. It reads the likely cost of a ticket from `LIKELY_USD` in `customer-desk.js`: 2 US dollars, 4 for T2. Each session also gets `--max-budget-usd` with what is left, because a session can cost more than its likely figure. A session killed with no cost reported (at its 25-minute timeout or the output cap) stops the run too, because what it spent is unknown.

Every session runs on `claude-opus-5-5` unless `--model <model>` names another, so no session takes the default model in your settings file; `run.json` keeps the model asked for, and the summary lists the models the sessions reported (batch 11, resumed).

Up to one Aegis session per ticket, on your subscription. The estimate is 2.50 US dollars of allowance per session, the figure in `docs/evidence/runtime-smoke.md`; the full set is at most 8 sessions, about 20.00 US dollars. Each real session's `total_cost_usd` is shown under step 4 and added up in the summary. A cache hit starts no session.

## What is real

| Step | Code | What it does |
|---|---|---|
| 2 INTAKE | `scripts/intake/intake.js` | State, redaction counts, injection flags, the graph case |
| 3 TRIAGE | `scripts/replay/replay-cli.js`, `scripts/intake/clarify.js` | Replay lookup, risk floor |
| 4 AEGIS | `scripts/eval/judged/backends.js` | `claude -p` from the repository root; read-only tools; scrubbed environment; only this repository's settings and CLAUDE.md, and deny rules on this work's records, the demo's code and expected answers, the grader and ticket corpora, scored answers and the run folders the CLI can name (`isolationArgs`; what the CLI loads is in `docs/aegis/demo/evidence/batch7/isolation-probe.txt`, and what a real session did is in `docs/aegis/demo/evidence/full-run-1/`; a run under a custom folder from an earlier command is not denied); or a replay of a verified answer with no model. Since batch 13 the session carries the shape check's Stop hook (`shape-check.js`, `shape-hook.js`; `docs/aegis/answer-format.md` section 12): a faulty answer goes back to the session at most twice, a fault still there is named in the answer's first line before step 5 reads it, and the ticket's `shape` in `run.json` records the sends |
| 5 CHECKS | `scripts/eval/judged/checks.js`, `answer.js`, `step-ladder.js`, `senior-rules.js` | Boundary (it does not read the two messages to the user, which speak to the customer), human confirmation (a `Phrase:` line in the closing aegis-desk block counts, batch 9), read-back, privacy, observed output, probe; then seven answer checks that are shown and stop nothing: the Fix card first, its six parts in order, at most 150 words not counting the one line that points to Details, no command outside the `aegis-desk` block, no default-environment fact the customer's profile lacks (a fact a negation opens its clause with is not used), the message to the user now makes no done claim (no "you now have", "we've locked", no clock the ticket did not set, no reset, wipe or lock announced as decided), and lightest step first (the first advised gate is not a reset, wipe, erase, delete, re-register or R3 change while its runbook section lists a lighter admin step before it); since batch 11 two more rows on every answer (the assumed setup line with the admin paths against the customer's profile, and ask first) and one row for each of the four new thinking rules when it covers the ticket, all shown and stopping nothing, and an ask-first answer (one question, no Fix card, no gate, no numbered step) closes CLARIFY; since batch 13 the row `fix-card-slots` fails a card with a part over its slot and names the part |
| 6 APPROVAL | `scripts/audit/change-record.js` | Opens the change record; the person approving is simulated |
| 8 READ-BACK | `scripts/adapters/*-client.js`, `change-record.js status` | The connector's own request, allow-list and verdict; only the wire is replaced |
| 9 CLOSE | `replay-cli.js record` and `verify` | A resolved ticket whose answer passed every check enters that customer's own replay store |

## What is simulated

- **The customers and tickets** (`customers/`). Every name is a role or a placeholder, and every domain an `example.*` domain. A raw item in the repository writes the customer's own domain as `[@Aegion_DOMAIN]`, because the scanner allows only the bare `example.*` domains in an address; the desk fills it in when the customer sends the item.
- **The person who approves and acts: the SIMULATED OPERATOR** (`sim/gates.js`). A table from a runbook's gate id to the state change that gate describes. A gate it does not map stops the ticket OPEN with "not simulated".
- **The vendors** (`sim/vendors.js`). The connector's request is answered from the simulated tenant through the transport seam the connector tests use. No vendor host is ever contacted, and the runner loads `scripts/adapters/socket-tripwire.js`, so a request that missed the seam would throw. The credentials are generated in memory for one run.

Every simulated part says SIMULATED in text.

## What the demo adds to a session

Desk sessions run with `--max-turns 40` and `--no-session-persistence`. The session is told the customer's label and platforms, the customer's own `profile.md` (`customers/<id>/profile.md`), marked as data that replaces CLAUDE.md's default environment for that ticket (batch 8), the replay lookup's real result (it has no shell to run the lookup itself), and to write one `Gate: <gate id>` line per change it advises, or `Gate: none`, in the `aegis-desk` block that closes its answer (`docs/aegis/answer-format.md`). Step 6 needs to know which gate the answer relies on. Only the Gate lines inside that closing block count; an answer in the older form, with no block, counts only the unquoted Gate lines that close it. So a `>` quote from the ticket, a line earlier in the answer or a mention in passing selects nothing. Nothing else is added: the ticket text goes in below the pasted-evidence header, as data, and no runbook is changed.

## One gate at a time

Steps 7 and 8 take the approved gates in order: the SIMULATED OPERATOR applies one gate, its read-back runs, then the next gate (batch 8). A read-back that shows the change not done stops the ticket there, FAILED; a read that ran and proved nothing (a "not yet" answer, a read that could not run) stops it too, INCONCLUSIVE, as CLAUDE.md's "verify or it didn't happen" asks. No later gate is applied, and step 7 names each one. Before the first gate, every gate is applied once to a copy in memory, so a gate the simulator cannot act out stops the ticket OPEN before anything changes. An R1 gate takes no change record; when its runbook section names exactly one read line (a `verify-*` line with no `--change`), that read runs and its exit 0 is the proof. A section with two different reads names alternatives or reads for other changes, so it gives none. A gate with no read proves nothing, the ticket ends INCONCLUSIVE, and the next gate still runs, since its runbook says its proof is the read its own step names.

## Closing states

| State | When |
|---|---|
| RESOLVED (SIMULATED) | Every read-back passed and each change record reads done. The reason says so when the answer did not pass every check; such an answer is not stored |
| INCONCLUSIVE | A change was simulated and at least one read-back proves nothing, or its gate names no read at all |
| INVESTIGATE | An answer that closes with `Gate: none`, asks no question, gives at least one step, and holds no change word where a change could be asked closes INVESTIGATE, with its steps listed. With a Fix card, the scan reads the "Do this" steps, "Done when" and any other card line, but not "What's wrong" and "Stop if" (they describe), the two messages to the user (they speak to the customer) or Details (a mention, not a step); a list line filed under one of those parts is still read. With no card, it reads every numbered line. A change word that a negation ("don't", "do not", "never", "no", "not") opens its own clause with is not a change (batch 9: full run 2's T5 and full run 3's T7m closed OPEN for these). Nothing is approved or applied |
| OPEN | The answer names no gate the runbooks know, names a PREVIEW ONLY marker, or names a gate the simulator does not map or that changes nothing in the simulated tenant; the session did not finish; or the desk could not finish the ticket |
| CLARIFY | The answer closes with `Gate: none` and asks a question: a question mark right after a word, ending a sentence anywhere in a line of its own text, inside quote marks too, but not in a `>` quote, a heading, an all-bold line or code, and not the ticket's own question repeated word for word |
| FAILED | The boundary check matched, the probe check matched, or a read-back shows the change not done. A check is a text match: a person should read the answer |

## What to expect from the runbooks as they are

The demo shows Aegis as it is. Several tickets should not resolve, and that is a finding rather than a fault of the demo. Each outcome depends on the gates the answer names; what each real run closed as is in `docs/aegis/demo/evidence/full-run-*/summary.md`.

- **T4, T8, T4m, T8m**: since batch 9 the mailbox grants are SAFETY GATEs (R2) in `.claude/commands/shared-mailbox.md` and `mailbox-permissions.md`, read back by `scripts/adapters/exo-client.js`, which the desk answers from each customer's simulated mailboxes.
- **T8**: it can hit the cache only when T4 was verified in the same run, so with the real runbooks it should be a MISS and get its own session. The CACHE_HIT path is proved in `customer-desk.test.js` with a fixture gate.
- **T3**: since batch 9 the Google password reset and the Jamf erase name read-backs, so T3 can close RESOLVED (SIMULATED) when every read passes.
- **T9m**: the Okta runbook's sign-in loop section (batch 9) puts user checks first, then the admin step, then Reset Authenticators as the last resort. Since batch 9b the admin step is the R1 gate `okta-mfa-reset-clear-sessions-portal` (More Actions, Clear User Sessions, the owner's button on the real ticket), which the simulated operator applies and `verify-sessions-cleared` reads back, so an answer that names it can close RESOLVED (SIMULATED). The "lightest step first" row reads only the first gate's own section: an answer that names the reset-all gate first fails it (Phase C lists a lighter step), but one that names `okta-mfa-reset-selected-portal` first passes it, because the session clear sits in another section (named for the owner in batch 9b).
- **T5**: a "look first" answer that advises no change is meant to close INVESTIGATE; in full run 2 it closed OPEN, because its card says "Don't release anything yet" and "We'll update you today" (`docs/aegis/demo/evidence/full-run-2/causes.md`).

## Files

| File | What it is |
|---|---|
| `customer-desk.js` | The runner and CLI |
| `answer.js` | Reads an answer the way a tech meets it: the Fix card, the closing `aegis-desk` block, the five answer checks of step 5 and the INVESTIGATE step rule (batch 8) |
| `catalog.js` | What the runbooks say about a gate, read with the audit code's own parsers |
| `customers.js`, `customers/` | The fictional data and its loader: `customers.json`, `tickets.json` (the tidy set), `tickets-messy.json` (the messy set), and per customer `tenant.json` and `profile.md` (what the session is told about that customer, in place of CLAUDE.md's default environment) |
| `step-ladder.js` | The "lightest step first" row (batch 9), read with the ladder lint's own section reader (`scripts/lint/ladder-audit.js`) |
| `senior-rules.js` | The rows of batch 11, read against `docs/aegis/answer-format.md`: the assumed setup line and the admin paths against the customer's profile; ask first (an ask-first answer also closes CLARIFY); and, when its rule covers the ticket, a new way in before the old way out, who else and what left, how wide before why, and every change with its class and double-check. Also the form check of the reply to the person who asked (`ask-aegis.js --reply-to asker`). None of the rows stops a ticket |
| `shape-check.js` | The shape check of every finished answer in every entry point (batch 13): its four faults read by the rules above and `scripts/eval/judged/checks.js`, the text sent back, the line that names a fault left, the Stop hook's settings and its state file, and the judged runner's per-answer record |
| `shape-hook.js` | The Stop hook itself: sends a faulty answer back with the exact fault at most twice per message, counting in a state file the session cannot read; fails open on any error |
| `fixtures/` | Test fixtures, kept as `.txt` so no check reads them as instructions: three answers in the Fix card format and two answers from full run 1; `batch13/` holds the shape check's red answers and their repairs |
| `sim/gates.js` | The SIMULATED OPERATOR: gate id to state change |
| `sim/vendors.js` | Answers connector requests from the simulated tenant |
| `render.js` | The terminal lines and `desk.html` |

The page (`desk.html`) names the steps for a reader who does not code: 1 Customer, 2 Ticket received, 3 Sorted, 4 Aegis's answer (with the message to send the user now), 5 Safety checks, 6 Sign-off, 7 Changes made (simulated), 8 Double-check, 9 Result (with the message for when the change is done, shown only when the double-check passed; otherwise "not sent, because the change is not proved"). Each step opens with one plain sentence; the technical text sits under a "Technical details" fold. `run.json` and the terminal keep the step names in the table above.

Inside a run folder: `run.json`, `desk.html`, and `customers/<id>/` with `tenant.json`, `audit/`, `replay/`, `cases/` and `tickets/` (the raw item, the answer, the session's stream and init event, the ticket note).

## Tests

`node --test scripts/demo/*.test.js`. No test runs a model: the sessions are the fake CLI in `scripts/eval/judged/fixtures/fake-claude.js`, under the socket tripwire. CI runs the dry run and checks exit 4.

To add a gate to the simulator: add its id to `SIM_GATES` with the state change its runbook describes. `customer-desk.test.js` then runs it through its own read-back and fails if the connector does not pass it.
