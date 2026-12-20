# Batch 16, code review round 1 (inline by the boss, Opus 5.5, xhigh; tier C)

Range: `25039410...ed505f2e` plus the two merges after it (`4c852303` claims C1 to C5, `c61f2ea7` names), evidence and the lockfile left out. REVIEW.md read from `main` at `16bc70f69345`. Read line by line: page.js, launch.js, company.js, contract.js, run.js, simulated.js, report.js, both launchers; the diffs of app.js, session.js, backends.js, config.js, charter.js, outbox.js, post.js, main.js, lookups.js, fakes.js, fake-slack.js, e2e.js, replay.js, the CI step; the claims and names merges.

5 findings, all nits; no important finding. Each is closed with a reason (checks.md H-CR1), none fixed in this round:

| # | File and line | Finding | Closed because |
|---|---|---|---|
| N1 | `apps/slack/src/page.js:258` | The textarea's text is compared after CR folding against the stored text before it, so a stored reply or note holding a CR records an edit on approval though nobody changed it. | session.js stores LF text; a CR comes only from a hand edit of the file, and the edit the history records is the text the person approved. |
| N2 | `apps/slack/src/page.js:214` | The approver's name has no length limit on the server (the form's maxlength is the browser's only). | Only the token holder can post; a long name lengthens one history line and changes no decision. |
| N3 | `apps/slack/src/launch.js:77` | `mkdirSync` with mode 0700 leaves an existing `--state` folder's mode as it is. | Every file in it is written 0600 (writePrivate); a folder the owner names keeps the mode the owner gave it. |
| N4 | `apps/slack/src/outbox.js:154` (setTimings) | A read and write with no lock: a `review approve` from another process in the instant between them would be lost. | It runs in the same tick the draft is written; a lost approval fails closed (the draft waits again); the review CLI cannot see a draft before it exists. |
| N5 | `apps/slack/src/contract.js:257` | Check (g)'s PERSON reads a name with trim only, not the outbox's new `named` rule. | The outbox refuses such a name since `c61f2ea7`, so no history entry it writes holds one; (g) is a scoring check, not a gate. |

Looked at and not a finding: page.js Host and token checks, the CSP, escaping, the redirect built from a pinned id; run.js resume (a kept turn's thread record is cut back to what it left), the thread file and `--out` checks, the budget stop; simulated.js's own config and empty deps; contract.js (c) asks, (d1) to (d3), (e), (f), (g) ordering against approvals; the launchers' install prompt (`npm ci --ignore-scripts`, only on y).
