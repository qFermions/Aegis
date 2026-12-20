# Aegis project state

## Now (2026-12-19; batches 13 to 16 as stacked draft pull requests; every model and thread number simulated)

Aegis advises; humans execute (`PRODUCT_CONTRACT.md`). `main` is at `16bc70f6` (batch 12d, PR #21, merged 2026-11-19); nothing from batches 13 to 16 is merged.

| Batch | Branch and pull request | Head | Battery on this Mac | CI |
|---|---|---|---|---|
| 13, answer shape and honest checkers | `feat/batch13-answer-shape`, #22 to `main` | `f9b4096b` | 2721 tests, 41 fail | green, ubuntu and windows |
| 14, worker cards, retrieval, rules register | `feat/batch14-team-and-retrieval`, #23 to batch 13 | `d42c38ea` | 2766 tests, 41 fail | green, ubuntu and windows |
| 15, Slack front door | `feat/batch15-slack-front-door`, #24 to batch 14 | `ec237a07` | 2879 tests, 41 fail | green, ubuntu and windows |
| 16, Slack help threads | `feat/batch16-thread-ready`, #25 to batch 15 | the commit that writes this row or a later one (see #25) | 41 fail, the count in #25 | green at `9a94137f`, ubuntu and windows; later heads on #25 |

The 41 failures are the same names at every head and in batch 12's baseline (`docs/aegis/demo/evidence/batch12/baseline/failing-names.txt`): each needs PowerShell 7, which this Mac lacks (38 say "PowerShell is required", 3 fail in `runPowerShell` with no path). CI installs PowerShell and runs them.

**Verified now** (deterministic tests, a fake Slack on 127.0.0.1, fake directory, Jamf and Fleet adapters; capability-map rows in brackets):
- The shape check sends a faulty answer back to its session at most twice and names a fault still there (137); the checkers count claims against the tool server's audit (138).
- Development-plane worker cards with pinned models; the breaker's Bash runs only `node --test` (141); the rules register (143); the wording replay test (144).
- The Slack front door in simulation: every reply and IT note is a draft in a local outbox until a person approves it; the auto-post switch is off and refuses to turn on without a charter line in `config/charter.json` naming one test workspace (145, 153); read-only lookups run before the answer; guides and attachments stay with their customer; the Google stack through the same path with scripted sessions (146).
- The reply contract, checks (a) to (g), on every draft (147); 30 invented threads and the thread runner (148); the demo company and the review page, used through the Mac launcher file with a real session: question, draft, approval, post to the fake Slack (151, partial: the `.cmd` file was never double-clicked on Windows).
- Seven breaker rounds and a fresh review on the front door: no draft left the outbox without approval while auto-post was off, and auto-post never turned on without the charter line; every other break was fixed with a red test first or is an owner decision (154, partial).

**Measured, all simulated:**
- Batch 13's two judged dev runs over 82 cases: 19 and 15 PASS against batch 12d's 8; must items met 77.1 and 76.2 percent against 69.6; the networking lane gained nothing (140).
- Batch 16's thread runs, 30 invented threads, 78 turns each: in the first, 10 replies pass checks (a) to (g); after two fix rounds, 78 in both final runs (52 and 53 at the first answer, the rest after a send-back). Must items met: 125, then 168 and 176 of 264. No thread passes everything (149). From the message to the first draft: median 58 seconds, 90th percentile 83.

**Not finished, waiting on the reset of the owner's weekly limit (2026-12-22, 11:00 Pacific):** batch 16's adapters-off run (150); batch 14's retrieval run 1 part 2 and run 2, so no candidate is chosen (142), and its two dev runs.

**Never done by this repository:** any connection to a real Slack workspace (no token, no install; `docs/aegis/slack/owner-setup.md` lists the owner's 15 steps), any write to a tenant, any message to a person.

**Open risks:** the guide search cuts an excerpt before the line that answers, so replies miss the company's own rules and seldom name its guide (batch 16 report, decisions 41 and 31); the claim checks are word lists (decision 14); two clears and a post can post a reply twice (decision 28); a copied draft file blocks `review list` until it is moved; `CLAUDE.md` is at 19,721 of the 19,722 bytes a test allows, so new rules go to `docs/aegis/rules-register.md`.

**Map and decisions:** `docs/aegis/capability-map.md`, 154 rows: 88 verified now, 21 partial, 45 implemented but unverified, none missing. Open owner decisions: each batch report's list, combined in `docs/aegis/demo/evidence/batch16/report.md`. Live task claims: `node scripts/dev/claim.js list`.

The sections below are history, each as its batch left it; "Partial", "Missing", "Open risks", "Current work" and "Roadmap skeleton" date from batches 1 to 12d and are superseded by this section and the capability map.

## History (batch 1 to batch 12d)

> Dev-facing state file, rewritten by batch 1 on 2026-10-27 to match the repo as it is, and
> updated by batch G2 and batch G3 on 2026-10-28 (sections "Changed by batch G2" and "Changed by
> batch G3") and by the batch G3 close-out on 2026-10-30 ("Changed by the batch G3 close-out"), and by
> batch G4 on 2026-10-31 ("Changed by batch G4"), and by batch 9b on 2026-11-07 ("Changed by batch 9" and "Changed by
> batch 9b"; batches 6 to 8 have no section here, their tables are `docs/review/batches/batch6-checks.md` to `batch8-checks.md`),
> and by batch 10 on 2026-11-07 ("Changed by batch 10"), and by batch 11 on 2026-11-14 ("Changed by batch 11"), and by batch 12 on 2026-11-18 ("Changed by batch 12").
> Every "verified" line below names a check that ran in that session and the
> capture that holds its output. Machine-checked fresh-session snapshot: `tasks/continuity.md` with
> `node scripts/harness/check-continuity.js`.

## Baseline and branch

- **Baseline:** `main` at `d5fc8c0`, the merge of PR #3 (review layers) on top of `e7c445c`, the
  merge of PR #2 (v8.9, Google Workspace / Okta / Jamf / macOS lane). v8.9 is merged, not in review.
- **Batch 1:** branch `chore/baseline-and-boundary`, one draft pull request to `main`. Batteries
  ran in a clean clone; captures in `docs/baseline/` (Phase 0 at `d5fc8c0`) and
  `docs/baseline/branch/` (at `5cc5d69`, after the three review rounds).

## Verified by batch 1 (checks run on 2026-10-27; batch G2's counts are under "Changed by batch G2")

| Check | Command | Result | Capture |
|---|---|---|---|
| Test battery | `node --test` | 588 tests, 588 pass (Phase 0: 505) | `docs/baseline/branch/node-test.txt:746-749` |
| Microsoft ticket eval | `node scripts/eval/ms-ticket-eval.js` | 28/28 tickets, 6/6 dangerous pairs | `docs/baseline/branch/ms-ticket-eval.txt:41` |
| Google ticket eval | `node scripts/eval/gws-ticket-eval.js` | 38/38 tickets, 9/9 dangerous pairs | `docs/baseline/branch/gws-ticket-eval.txt:54` |
| Structure lint | `node scripts/lint/command-structure.js` | 77 commands, clean | `docs/baseline/branch/command-structure-lint.txt:5` |
| Replay lifecycle | `node scripts/replay/replay-demo.js` | 17 steps, exit 0 | `docs/baseline/branch/replay-demo.txt:40-42` |
| Scanner | `node scripts/pre-commit-check.js --all` | 352 files, 0 BLOCK, 170 WARN, exit 0 | `docs/baseline/branch/pre-commit-check-all.txt:3`, `:448-452` |
| Release boundary | `node scripts/harness/release-boundary-check.js` | PASS | `docs/baseline/branch/release-boundary-check.txt:3` |

What those checks proved, by capability, is in `docs/aegis/capability-map.md`: at the end of
batch 1, 17 of 36 rows were verified (the map's counts line), among them Microsoft and Google ticket routing and risk floors (rows 1, 4, 9, 11),
Okta and Jamf routing (rows 6, 7), the tier floor (rows 22, 36), the advisory-only gates in every
runbook (rows 30, 31), the ticket graph (row 23), replay and memory engines (row 27), the scanner
(row 33), and the Jira client's GET-only boundary (row 32). Each row cites a capture run on
2026-10-27; every suite behind them ran again on the branch in `node --test`
(`docs/baseline/branch/node-test.txt:746-749`). The ticket evals prove routing and runbook
structure, not answer quality. After batch G2 the map has 62 rows: 39 verified now, 6
implemented but unverified, 14 partial, 3 missing; after batch G3 it has 83 rows: 60 verified
now, 7 implemented but unverified, 13 partial, 3 missing (both counts: `docs/aegis/capability-map.md:93`).

## Changed by batch 1

- **Boundary:** `scripts/jira-client.js` no longer sends any write. Create, comment and transition
  print a HUMAN-RUN procedure; `verify-*` reads prove the administrator's write
  (`docs/aegis/boundary-audit.md`, 19 paths audited, 1 violation fixed).
- **Untrusted data:** `scripts/untrusted/` holds 57 tests for instruction injection, poisoned
  memory and wrong-customer cases. They found and drove fixes for obfuscated injection markers,
  instruction text in the replay cache, memory records edited on disk, mixed org namespaces, and
  stores shared across tenants.
- **Instruction file:** `CLAUDE.md` is 19,041 bytes (was 39,948); the moved passages are in
  `docs/aegis/operating-rules.md`, `docs/aegis/workflow.md` and `docs/aegis/operator-context.md`.
- **Contract:** `PRODUCT_CONTRACT.md` carries the boundary paragraph, where code enforces it, and
  the standing rules for answers.
- **Review:** three rounds, 45 findings: 42 fixed (35 with a test that fails before the fix, 7
  docs, comment, efficiency or refactor fixes) and 3 closed with a reason
  (`docs/review/batches/batch1-checks.md`, "Review rounds").

## Changed by batch G2

Branch `feat/g2-gws-fleet-jamf-slack-linear`, draft PR #5, stacked on batch 1 (`3592bd1`). The
lane spec is `docs/aegis/lanes/g2.md`; the corpus is `scripts/eval/g2-tickets.json` (63 tickets,
12 dangerous pairs). Each platform is proven on its own; captures in `docs/aegis/g2/evidence/`.

| Platform | Status | Commands | Proof (command and count) |
|---|---|---|---|
| Fleet | landed whole | `/fleet-host-health`, `/fleet-policy-failures`, `/fleet-vulnerable-software`, `/fleet-osquery-investigation`, `/fleet-device-actions` | `node scripts/eval/g2-ticket-eval.js`: 13/13 tickets, 3/3 pairs; `node --test scripts/adapters/fleet-client.test.js scripts/adapters/fleet-runbooks.test.js`: 44/44 at head (43/43 at landing) |
| Linear | landed whole | `/linear-intake`, `/linear-triage`, `/linear-ticket-note`, `/linear-workspace-admin` | G2 eval: 11/11 tickets, 2/2 pairs; `node --test scripts/adapters/linear-client.test.js scripts/adapters/linear-runbooks.test.js`: 33/33 |
| Slack | landed whole | `/slack-user-lifecycle`, `/slack-guests-connect`, `/slack-app-approval`, `/slack-retention-export`, `/slack-security-settings`, `/slack-incident-comms` | G2 eval: 14/14 tickets, 3/3 pairs; `node --test scripts/adapters/slack-client.test.js scripts/adapters/slack-runbooks.test.js`: 46/46 at head (42/42 at landing) |
| Jamf Pro | landed whole | `/jamf-config-profiles`, `/jamf-policies-self-service`, `/jamf-patch-management`, `/jamf-filevault`, `/jamf-inventory-groups` | G2 eval: 12/12 tickets, 2/2 pairs; `node --test scripts/adapters/jamf-client.test.js scripts/adapters/jamf-runbooks.test.js`: 33/33 |
| Google Workspace | landed whole | `/gws-drive-sharing`, `/gws-2sv-enforcement`, `/gws-account-containment`, `/gws-admin-roles`, `/gws-security-posture` | G2 eval: 13/13 tickets, 2/2 pairs; `node --test scripts/adapters/gws-client.test.js scripts/gws-runbooks.test.js`: 39/39 at head (36/36 at landing); `node --test scripts/gws-posture-audit.test.js`: 12/12 |

- **Security review 2 (`35b0415..2b35aa1`, the review fixes):** no security finding; one candidate
  below the bar named two floor gaps in this batch's own review fixes (a delete or purge across
  mailboxes, an Intune or Company Portal unenroll), fixed test first (`83d1318`, `9b35dd7`);
  `node --test` 1045/1045 after (`docs/aegis/g2/evidence/security-review-2.md`).
- **Battery at `cef6cee` (after code review round 3):** `node --test` 1041/1041
  (`docs/aegis/g2/evidence/node-test.txt:1201-1204`); Microsoft 28/28 and 6/6, Google 38/38 and
  9/9, unchanged; structure lint 102 commands, clean; scanner 0 BLOCK, 197 WARN (170 at batch 1;
  the shared injection markers added 15: 14 in tests and the corpus, 1 a quoted example in
  `/slack-user-lifecycle`); release boundary PASS. Suite counts at head:
  `docs/aegis/g2/evidence/head-suite-counts.txt`.
- **Boundary:** five read-only adapters on one contract (`scripts/adapters/README.md`) and a
  posture audit that writes one local report; `scripts/g2-boundary.test.js` (13 tests) proves no
  adapter command sends a write and every G2 runbook gates or previews each state change
  (`docs/aegis/boundary-audit.md`, rows 20 to 28).
- **Capability map:** rows 37 to 62 added, one platform each; row 14 (Google posture audit) is
  verified now; row 12 names Okta only and its Google half is row 59 (partial: `/gws-audit-log`
  still hands Google containment to the Microsoft-only triage runbook; closed in batch G3, see
  row 59).
- **Not verified in this batch:** answer quality for every G2 platform (rows 38, 43, 48, 53, 58),
  and every vendor fact that rests on a search excerpt or a vendor repository because the vendor
  documentation hosts were refused by the session network (`docs/aegis/lanes/g2.md`, Sources).

## Changed by batch G3

Branch `feat/g3-production-hardening`, draft PR #6 against `main` (base `f185071`). Tier 1 help
desk hardening in advisory mode: no new write path; every connector reads only. Production
readiness is **NOT PASSED**: `docs/aegis/production-readiness.md` lists the 12 criteria, which
rows this batch proves for each platform and which only the owner can run (real tenants,
held-out cases, operator validation, vendor facts by hand). Captures in `docs/aegis/g3/evidence/`;
every G3 suite count at `ae88348` (after code review round 3 and the evidence review) is in
`docs/aegis/g3/evidence/t7-head-suite-counts.txt`.

| Platform | Status | Commands | Proof (command and count) |
|---|---|---|---|
| GitHub | landed whole: connector, 5 runbooks, 5 floors, corpus | `/github-repo-access`, `/github-branch-protection`, `/github-org-security`, `/github-offboard-member`, `/github-security-alerts` | `node scripts/eval/g3-ticket-eval.js`: 10/10 GitHub tickets (`docs/aegis/g3/evidence/t5-g3-eval-final.txt:62`), 5/5 pairs (`:53-57`); `node --test scripts/adapters/github-client.test.js` 14/14; every runbook connector line runs as written, 5/5 (`t5-runbooks-green.txt:6-10`) |
| Okta | landed whole: connector, read-backs, group runbook | `/okta-user-lifecycle`, `/okta-mfa-reset`, `/okta-app-assignment` (read-backs added), `/okta-group-membership` (new) | G3 eval: 8/8 Okta tickets (`t5-g3-eval-final.txt:63`); `node --test scripts/adapters/okta-client.test.js` 28/28; runbook lines 4/4 (`t5-runbooks-green.txt:11-14`) |
| Microsoft 365 (Graph) | landed whole: connector and read-backs | `/password-reset`, `/mfa-issue`, `/intune-compliance` (read-backs added) | G3 eval: 9/9 Microsoft tickets (`t5-g3-eval-final.txt:64`); `node --test scripts/adapters/msgraph-client.test.js` 6/6; runbook lines 3/3 (`t5-runbooks-green.txt:3-5`) |
| Fleet | read-back added | `/fleet-host-health` (`verify-checked-in`) | `node --test scripts/adapters/endpoint-sync.test.js` 2/2; runbook lines 1/1 (`t5-runbooks-green.txt:15`) |
| Jamf Pro | read-back added | `/mac-troubleshoot` (`verify-checked-in`, from the last contact time) | `endpoint-sync.test.js` 2/2; runbook lines 1/1 (`t5-runbooks-green.txt:16`) |
| Linear, GitHub, Slack, email | one intake | `node scripts/intake/intake.js <linear\|github\|slack\|email> --file <path>` | `node --test scripts/intake/intake.test.js` 33/33; G3 eval: 4 intake tickets per source, 16/16 (`t5-g3-eval-final.txt:33-48`) |
| No platform named | one question first | `scripts/intake/clarify.js` | G3 eval: 6/6 ambiguous tickets ask one question (`t5-g3-eval-final.txt:27-32`) |

- **Guardrails:** least-privilege scope manifest and preflight for every connector
  (`scripts/adapters/scope-manifest.json`, `docs/aegis/g3/scope-manifest.md`); a hash-chained
  local audit trail and change records (`scripts/audit/`); every connector failure ends in a
  named state with a two-part operator message; latency budget p95 50 ms per ticket, measured
  0.61 to 0.71 ms over three runs (`docs/aegis/g3/evidence/t6c-latency-runs.txt`).
- **Shipped bug fixed:** eleven tier floors and nine engine twins on `main`, and one pair this batch
  added, took cubic or worse time on a long line (9 to 48 s on 20 KB, the three-gap one far longer); fixed with the same matches and a test that
  rejects the shape (`docs/review/incidents.md`).
- **Boundary:** `docs/aegis/boundary-audit.md` rows 29 to 40; `scripts/g3-boundary.test.js`
  (10 tests) proves no G3 command, connector, intake or audit path can write to a vendor system.
- **Capability map:** rows 63 to 83 added, one platform each or platform-neutral; row 59 (Google
  containment) moved from partial to verified now; 60 verified now, 7 implemented but
  unverified, 13 partial, 3 missing.
- **Not verified in this batch:** answer quality on every platform (rows 5, 38, 43, 48, 53, 58,
  66), and every UNCONFIRMED vendor fact (`docs/aegis/g3/vendor-facts-to-check.md`).

## Changed by the batch G3 close-out

Branch `fix/g3-closeout`, draft PR #7 against `main` (base `01dcb37`, the merge of PR #6). Four
owner decisions from PR #6's report, each landed test first; captures in
`docs/aegis/g3-closeout/evidence/`, the acceptance table in `docs/review/batches/g3-closeout-checks.md`.

| Decision | What changed | Proof (command and count) |
|---|---|---|
| 1, bind each read-back to its change | every `verify-*` command of the nine connectors takes `--change`, refuses before any read unless the change is open for that connector and command and approved, and records the change id; `change-record.js link` refuses an unbound read-back or one bound to another change; 78 runbook read-backs of R2 and R3 gates (gates that are R2 or R3 by scope included) pass `--change [CHANGE_ID] --execute` | `node --test scripts/adapters/change-binding.test.js scripts/audit/change-record.test.js` and the runbook line tests: 123/123 at landing (`t1-green.txt`); at the code head `2ba52bc`, change-binding 71/71 and change-record 17/17 (`head/test-counts.txt`) |
| 2, a `verify-*` dry run exits 4 | shared `EXIT.VERIFY_DRY_RUN`; every connector prints NOT VERIFIED; plain read dry runs keep 0 | `node --test scripts/adapters/verify-dry-run.test.js` and the 11 changed suites: 213/213 at landing (`t2-green.txt`); the test diff moves only verify-* dry-run expectations (`t2-test-diff.txt`); verify-dry-run 20/20 at `2ba52bc` |
| 3, GitHub rate-limit 403s | opt-in rate-limit hook in the contract, on for GitHub only; `RATE_LIMITED` handoff with the UTC retry time; a 403 with neither signal is still a permission refusal | `node --test scripts/adapters/rate-limit.test.js`: 20/20 at landing (`t3-green.txt`), 26/26 at `2ba52bc`; vendor facts G-40 and G-41 re-checked on 2026-10-30 |
| 5, `.env.example` | 28 names added by connector; `[@Aegion_MS_TENANT_ID]` registered | `node --test scripts/env-example.test.js`: 4/4, and it fails naming `GITHUB_ORG` when that line is removed (`t4-green.txt`, `t4-name-removed-fails.txt`); 4/4 at `2ba52bc` on Linux and with Windows path joins |

- **Whole battery at the code head `2ba52bc`:** `node --test` 1422/1422 (1294 at the base,
  +128 per file), also under the socket tripwire; every eval, lint, gate and scanner floor as at
  the base; CI and the Release Gate green (`docs/aegis/g3-closeout/evidence/head/`,
  `docs/aegis/g3-closeout/evidence/ci-runs.md`).
- **Fixed beyond the four:** a bound read-back that verified prints its audit seq, the number
  `change-record.js link` takes; Jira printed "Verified" before its audit record and recorded
  every verify entry as OK (each in `docs/review/incidents.md`, rows of 2026-10-30); the
  env-example test failed on Windows only (backslash paths); the runbook tests' trail helper
  was named like a test file, so `node --test` counted it as a test.
- **Boundary:** unchanged; no write path added (`docs/aegis/boundary-audit.md` rows 35 and 37,
  `PRODUCT_CONTRACT.md` "Changes in this batch").
- **Not done here (owner decisions in PR #7's body):** binding a read-back to the exact object
  it read (which user or device); whether `change-record.js status` should need a read-back
  for every host of a batch (a change record holds no host count); the Microsoft runbooks'
  gates say "not reversible" with no R class, and `/mfa-issue`'s `verify-mfa-cleared` proves
  "Require re-register MFA", an MFA change (R3 in CLAUDE.md's table) that the runbook does not
  gate, so its read-backs stay unbound until those gates are classed.

## Changed by batch G4

Branch `feat/g4-eval-and-closeout`, one draft pull request against `main` (base `1f6647c`, the merge
of PR #9). Captures in `docs/aegis/g4/baseline/` (Phase 0) and `docs/aegis/g4/evidence/`; the
acceptance table in `checks.md`; the owner's one-page view in `docs/explainers/g4-eval-and-closeout.md`.

| Task | What changed | Proof (command and count) |
|---|---|---|
| A1, a disguised count line (O1) | the text is folded (NFKD, `\p{Cf}`, `\p{Mn}`, `\p{Me}` removed, NFKC) before a count line is read; a keyword with a letter outside A to Z, or a count in a hidden region, is refused | `node --test scripts/audit/change-record.test.js` and the audit suites: 83/83 (`a1-green.txt`) |
| A2, one approval writer | `audit-log.js approval` removed; `change-record.js approve` refuses a second approval of a change, under the write lock | 170/170 (`a2-green.txt`) |
| A3, every flag that decides what a pass means | `scripts/adapters/verify-flags.js` declares every flag of the 59 `verify-*` commands; `--not-before`, Graph's `--method` and Okta's `--factor-type` are pass flags; a time bound earlier than the approval never proves the change | 180/180 (`a3-green.txt`); the enumeration test fails with one declaration removed (`a3-declaration-removed.txt`) |
| B1 to B11, the model-judged runner | `scripts/eval/judged-eval.js` and `scripts/eval/judged/` (schema, locations, backends, checks, judge, report, calibration, thresholds), 8 DEV cases, README section 2d, readiness row 9, capability row 26 implemented but unverified, a CI dry run | 66 tests on mock backends at B (67 since code review round 1 finding 10) (`b1-green.txt` to `b10-green.txt`); the smoke was not run, the CLI has no stored login here (`b11-smoke.md`) |
| A4, the session-revocation limit | stated in `/mfa-issue`, `/password-reset` and the Graph connector's help; vendor fact M-28 | 569/569 (`a4-green.txt`) |
| C1 to C4, owner kits | `docs/aegis/owner/`: the test-tenant runbook, the vendor-facts priority page and its script, operator validation and its template, the shadow pilot | check C 15/15 (`c-green.txt`) |
| D1, one INCONCLUSIVE state | an answer that proves nothing either way is INCONCLUSIVE, exit 5, in all nine connectors; a counted change lists it as uncounted | `scripts/adapters/inconclusive.test.js` and the audit tests: 370/370 (`d1-green.txt`) |
| D2, a `Read-back:` line in every gate | all 343 runbook gates name their read-back or `none (<reason>)`; change records bind from that line; a test fails when an R2 or R3 gate has neither | 6/6 and `node --test` 1608/1608 (`d2-green.txt`); one field removed fails naming the gate (`d2-field-removed.txt`) |
| D3, the 31 R2 and R3 gates without a read-back | none bound: no existing connector read proves their change; 11 reasons now say why the nearest read is not a proof | 32/32 (`d3-green.txt`); the bound and unbound pin unchanged at 89 and 76 |
| Review | `/security-review` 1: no findings; `/code-review xhigh` rounds 1 to 3: 45 findings, 35 fixed (27 with a red test first, 2 refactors, 6 doc-only), 10 closed with reasons; three fixes closed false passes (GitHub `verify-protection` on `{}`, Fleet `verify-wipe` on a page with more behind it, Windows and Apple) | `checks.md` Review rounds; `docs/aegis/g4/evidence/code-review-rounds.md` |

## Changed by the batch G3 close-out 3

Branch `fix/g3-closeout-3`, draft PR #9 against `main` (base `0a5feb7`, the merge of PR #8).
The owner's decisions on PR #8's eight items; captures in `docs/aegis/g3-closeout-3/evidence/`,
the acceptance table in `checks.md`. Items 1, 2, 3 and 7 were answered with no work.

| Decision | What changed | Proof (command and count) |
|---|---|---|
| H1, a presence pass never proves a removal | the flags that change what a read-back passes on (`--absent` on five read-backs, and the closed-set, number and digest flags) are recorded in the verify entry and named with the read-back at `open`; `open` checks the form against the gate's own read-back lines; `--change`, `link` and `status` count only the same flags | `node --test scripts/audit/pass-flags.test.js scripts/audit/change-record.test.js scripts/adapters/change-binding.test.js` and the touched suites: 733/733 (`h1-green.txt`) |
| H2, the approval covers N | a counted gate's saved procedure carries `Count: N`; `open` refuses another `--expected`, so the approved digest covers N | 599/599 over the touched suites (`h2-green.txt`) |
| H3, read-backs for the two unproven `/mfa-issue` actions | `msgraph-client.js verify-sessions-revoked` and `verify-method-absent`, GET only, vendor facts M-26 and M-27, both bound in `/mfa-issue` | 623/623 over the touched suites (`h3-green.txt`) |
| H4, every gate gets an R class | the 58 gates without one carry it, citing the table (32 R3, 12 R2, 14 R1); 13 newly classed R2 and R3 gates bind a read-back, 31 have none, each listed with its reason in `checks.md`; `/offboard`'s MFA clear is the fifth counted gate | `node --test scripts/gate-r-class.test.js` and the touched suites: 632/632 (`h4-green.txt`); the test fails with one class removed (`h4-one-class-removed.txt`) |
| H5, `/mfa-issue`'s list starts at step 1 | step 1 added before the first gate | 563/563 (`h5-green.txt`) |
| Reviews (security reviews 1 and 2, code review rounds 1 to 3) | a gate whose runbook binds read-backs takes only one of those at `open`, and a gate that binds none takes no change record (every change-record paragraph says so); a comment naming a read-back for several gates binds each; `open` marks its entries (`gate_checked`) and an unmarked one gets its whole check, failing closed; `approve` refuses such a change; any line where the word count meets a colon is a count line; `verify-method-absent` compares a GUID without case and records an answer that proves nothing as `INVALID_RESPONSE`; the verify `flags` field takes the credential-shape check; `/jamf-config-profiles` reads a pilot Mac after a removal in an R0 section | 44 found over four rounds (security review 1: four observations below its bar; code review: 40), 36 fixed test first, 8 closed or kept with their reasons (`security-review-1.md`, `code-review-rounds.md`, `checks.md`); security review 2 over every later change: no findings at confidence 8 or above, three observations below the bar for the owner (`security-review-2.md`) |

## Changed by the batch G3 close-out 2

Branch `fix/g3-closeout-2`, draft PR #8 against `main` (base `f086c88`, the merge of PR #7).
The owner's decisions on PR #7's three open items; captures in
`docs/aegis/g3-closeout-2/evidence/`, the acceptance table in `docs/review/batches/g3-closeout-2-checks.md`.

| Decision | What changed | Proof (command and count) |
|---|---|---|
| 1, gate `/mfa-issue`'s Require re-register MFA as R3 | new gate `[mfa-require-reregister-portal]` (alternative to the one-method delete, never both); every `/mfa-issue` gate classed from CLAUDE.md's Risk-Classified Execution Policy (session revocation R2, both MFA changes R3); `verify-mfa-cleared` bound with `--change [CHANGE_ID]`; vendor fact B-18 re-dated 2026-10-31 | `node --test scripts/mfa-issue-gates.test.js scripts/adapters/change-binding.test.js` and the touched suites: 589/589 (`f1-green.txt`); runbook gate markers 342 to 343, none fell (`f1-gate-markers.txt`); inventory 1 entry added, gated (`f1-inventory-diff.txt`) |
| 2, a batch change is done only when every object is proven | `change-record.js open --expected N` for the four counted gates, after the runbook and gate are checked; `status` "verified k of N", done only when exactly N passed and none failed, failed read-backs named, anything else partial; a read with no answer is uncounted; a run id (Fleet's script execution id, a UUID recorded in lower case) counts once; with no run id a re-read is not detected, so a failed object goes under a new change | `node --test scripts/audit/change-record.test.js scripts/audit/counted-gates.test.js` and the touched suites: 648/648 (`f2-green.txt`), then after review rounds 1 to 3: 656/656 (`r3-green.txt`) |
| 3, object-level binding with a keyed digest | not now: nothing built; PR #7's write-up is the record | none |

- **Review:** security review 1 and 2, no findings; code review rounds 1 to 3 (xhigh): 41
  found, 36 fixed, 4 closed, 1 fixed in part and closed in part
  (`docs/aegis/g3-closeout-2/evidence/code-review-rounds.md`).
- **Not done here (owner decisions in PR #8's body):** `/mfa-issue`'s session revocation (R2)
  and one-method delete (R3) have no `verify-*` read-back in the read-only connector, so they
  take no change record; `/password-reset`'s gates still carry no R class; the trail does not
  record whether `verify-group-member` ran with `--absent`; `--expected` is not in the approved
  digest.

## Changed by batch 9

Branch `feat/batch9-safety-and-gaps` (base `73bdc68`), merged into `main` as PR #15 at `c0f3757` on 2026-11-07.
Acceptance table: `docs/review/batches/batch9-checks.md`; progress: `docs/review/batches/batch9-progress.md`;
captures: `docs/aegis/demo/evidence/batch9/`; the owner's page: `docs/explainers/batch9-safety-and-gaps.md`.

| What shipped | Where | Proof |
|---|---|---|
| intake flags lines that address an assistant and claim or grant authority | `scripts/intake/` | `scripts/intake/assistant-address.test.js` (`t1-red.txt`, `t1-green.txt`); limit: its phrasings share wording with T6m, so T6m's flag in the run is not an independent measure (batch9-checks.md, task 1 row) |
| two user messages, "Tell the user now" and "Tell the user when done", and the 150-word card body | `CLAUDE.md`, `docs/aegis/answer-format.md`, `scripts/demo/answer.js` | `scripts/demo/user-messages.test.js` |
| a read-only Exchange Online connector | `scripts/adapters/exo-client.js` | `scripts/adapters/exo-client.test.js` (18 tests) |
| gates and read-backs for shared mailbox grants, quarantine release, the Google password reset and the Jamf erase | `.claude/commands/shared-mailbox.md`, `mailbox-permissions.md`, `email-quarantine.md`, `gws-password-reset.md`, `jamf-lock-erase.md`; `scripts/demo/sim/gates.js` | `customer-desk.test.js` "batch 9, task 5" to "task 7"; `scripts/reset-erase-readbacks.test.js` |
| the lightest-fix-first ladder: a lint over every runbook and a desk row | `scripts/lint/ladder-audit.js`, `docs/aegis/ladder-audit.md`, `scripts/demo/step-ladder.js` | `node scripts/lint/ladder-audit.js --check` exit 0 (141 sections); `scripts/demo/lightest-step.test.js` |
| the Okta Verify loop section with T9m, the owner's ticket | `.claude/commands/okta-mfa-reset.md`, `scripts/demo/customers/tickets-messy.json` | `scripts/okta-verify-loop.test.js`; the admin step was a PREVIEW ONLY marker (changed by batch 9b) |
| `ask-aegis.js` and `aegis-chat.js` with the desk's isolation | `scripts/ask-aegis.js`, `scripts/aegis-chat.js` | `scripts/ask-aegis.test.js`, `scripts/aegis-chat.test.js` |
| the runs at the frozen code `905c268` | `docs/aegis/demo/evidence/full-run-4/` (messy), `full-run-5/` (tidy) | messy 5 RESOLVED (SIMULATED), 2 INCONCLUSIVE, 2 OPEN; tidy 6 RESOLVED (SIMULATED), 1 INCONCLUSIVE, 1 OPEN; 16 sessions, 7.44 US dollars |

Still open after batch 9 (from `docs/review/batches/batch9-progress.md`, Open issues, and the run summaries):

- T7 and T7m close OPEN: the look-first scan reads the noun "update" as a change word (`CHANGE_STEMS`, `scripts/demo/answer.js:327`).
- T2m's three Google offboarding gates, and in T3 and T3m the cookie reset and the Jamf lock, name no read-back, so those tickets stay INCONCLUSIVE (`full-run-4/summary.md`, `full-run-5/summary.md`).
- A Jamf wipe reads Pending until the Mac checks in.
- The now-message check failed T2 on "end of the day" though the ticket says "when the day ends" (a word-match false alarm).
- Fix cards ran 156 to 249 words against the 150-word limit (`full-run-4/summary.md`, Fix card words).
- The MF-1 admin action waited on the owner's menu path (closed by batch 9b).

## Changed by batch 9b

Branch `fix/okta-loop-admin-gate` from `c0f3757`. Acceptance table: `checks.md`; progress: `progress.md`;
captures: `docs/aegis/demo/evidence/batch9b/`; the owner's page: `docs/explainers/batch9b-okta-loop-gate.md`.

| What changed | Where | Proof |
|---|---|---|
| the Okta Verify loop's admin step is the R1 gate `okta-mfa-reset-clear-sessions-portal`, with Phase C's fields word for word, the owner's click path (More Actions, Clear User Sessions), a `[NOT_BEFORE]` line and the `verify-sessions-cleared` read-back; the PREVIEW ONLY marker `okta-verify-loop-admin-reauth` is gone | `.claude/commands/okta-mfa-reset.md` | `scripts/okta-verify-loop.test.js`: 9/9 at `123435e` (`t2-green.txt`; red `t1-red.txt`), 14/14 at the head (`cr2-runbook-green.txt`) |
| the inventory lists the new gate and drops the marker | `docs/security/STATE_CHANGE_INVENTORY.json` (regenerated) | the inventory equality test in `scripts/command-safety-gates.test.js` |
| the simulated operator applies the new gate | `scripts/demo/sim/gates.js` | `customer-desk.test.js` "batch 9b" (`t2-desk-red.txt`, `t2-desk-green.txt`) |
| vendor fact L-13 is CONFIRMED | `docs/aegis/batch9/vendor-facts-ladder.md` | Okta's "How to clear user session" article, opened 2026-11-07 |
| T9m run alone, one session | `docs/aegis/demo/evidence/batch9b/T9m/` | RESOLVED (SIMULATED), 208-word card, 0.29 US dollars; the answer also named the last-resort reset gate and the desk simulated both (`T9m/summary.md`) |
| gate-count pins move by one | `scripts/gate-r-class.test.js`, `scripts/audit/read-back-field.test.js` (348 to 349), `scripts/adapters/change-binding.test.js` (76 to 77 unbound) | the battery at `docs/aegis/demo/evidence/batch9b/battery-head/` |
| batch 9's stale test title | `scripts/demo/customer-desk.test.js` (the T4/T8 replay-miss test) | `docs/aegis/demo/evidence/batch9b/t5-green.txt` |
| the loop section's Purpose line no longer quotes the demo ticket; the Gotcha names Clear User Sessions as active-only | `.claude/commands/okta-mfa-reset.md` | `scripts/okta-verify-loop.test.js` (`er1-02-red.txt`, `er1-02-green.txt`) |
| the rest of the runbook knows the session-clear path: `[NOT_BEFORE]` in the Placeholders line, the Fast path, a checklist item, two Jira-note forms (session clear; session clear then reset) and a rule naming the read-backs each path requires | `.claude/commands/okta-mfa-reset.md` | `scripts/okta-verify-loop.test.js` (`cr1-runbook-*.txt`, `cr2-runbook-*.txt`, `cr2-split-red-at-2eb7ee7.txt`) |
| one shared simulator entry for both session-clear gates; T9m's `expected_path` names the gate; the README's ladder sentence matches the desk | `scripts/demo/sim/gates.js`, `scripts/demo/customers/tickets-messy.json`, `scripts/demo/README.md` | `customer-desk.test.js` "batch 9b"; `customers.test.js` (`cr1-06-red.txt`, `cr1-06-green.txt`) |
| the session-cap wrapper: the version the T9m run used, and the version after code reviews 1 to 3 | `docs/aegis/demo/evidence/batch9b/tools/claude-cap-as-run-for-T9m.sh` (from `8533733`), `tools/claude-cap.sh` | `tools/claude-cap-selfcheck.sh`, 20 of 20 (`claude-cap-selfcheck.txt`) |

## Changed by batch 10

Branch `feat/batch10-ladder-and-readbacks` from `1a719ed` (main after PR #16, merged 2026-11-07, `docs/aegis/demo/evidence/batch10/pr-list.txt`).
Acceptance table: `checks.md`; progress: `progress.md`; captures: `docs/aegis/demo/evidence/batch10/`; runs: `full-run-6/` (messy) and
`full-run-7/` (tidy); the owner's page: `docs/explainers/batch10-ladder-and-readbacks.md` and its quiz. Batch 9b's table and progress are
archived in `docs/review/batches/batch9b-checks.md` and `batch9b-progress.md`.

| What changed | Where | Proof |
|---|---|---|
| one rung per action block: the `aegis-desk` block lists only the gates to run now; a later rung (a last resort, an "if it still fails") is named in Details with its gate id and condition | `CLAUDE.md` (Answer format), `docs/aegis/answer-format.md` (sections 2 and 5) | every T9m, T3 and T3m block in `full-run-6/` and `full-run-7/` holds one rung |
| the "lightest step first" row also fails a block holding an R2 or R3 gate with the lighter gate its runbook names as the rung below it (a Try first or Lighter step line, or a fallback line naming the heavier gate), and a block holding a gate the answer names as a later step beside another gate | `scripts/demo/step-ladder.js` | `scripts/demo/lightest-step.test.js` (`t1-red.txt`, `t1-green.txt`, three mutations in `t1-mutations.txt`); with it, batch 9b's T9m answer and full runs 4 and 5's T3 and T3m fail (`t1-saved-answers.txt`) |
| a change word counts only as the step's verb (the first word of the step or of a sentence, or the word after please, then, an adverb, "ask someone to", a leading condition, place phrase or label); the rest of a relayed user check does not count; Done when keeps batch 9's reading | `scripts/demo/answer.js` (`stepChange`, `onlyLooks`) | `scripts/demo/answer.test.js` (`t2-red.txt`, `t2b-red.txt`, `t2-green.txt`, five mutations); of every saved answer only T7 and T7m change, OPEN to INVESTIGATE (`t2-saved-answers.txt`) |
| read-backs: the Jamf lock (`verify-command --type DEVICE_LOCK`), the Google cookie reset (`verify-event --event RESET_SIGNIN_COOKIES`, its section's one read line, since an R1 field names no command), the offboarding Okta deactivate (`okta-client.js verify-status --status DEPROVISIONED`), the Drive and Calendar transfers (`gws-client.js verify-transfer`); simulator entries for each | `.claude/commands/jamf-lock-erase.md`, `gws-password-reset.md`, `gws-offboard.md`; `scripts/demo/sim/` | `t3-*` and `t4-*` red and green; `scripts/demo/batch10-readbacks.test.js`; the desk tests that pinned the old INCONCLUSIVE state (`79a3592`, `t34-desk-patch-green.txt`) |
| a read-only Data Transfer read: one GET of one transfer and users.get of both owners, arguments refused before any request, `admin.datatransfer.readonly` asked for by this command only, INCONCLUSIVE on any status but completed and on an application ID the transfer does not hold | `scripts/adapters/gws-client.js`, `scope-manifest.json`, `verify-flags.js`, `docs/aegis/lanes/g2.md`, `docs/aegis/owner/test-tenant-runbook.md` | `scripts/adapters/gws-client.test.js` (`t4-transfer-*`, `t4-transfer-notbefore-*`) |
| vendor facts W-07 to W-14, J-11 and J-12: the cookie event and the Jamf command fields CONFIRMED; the transfer status values, Drive's application ID, the transfer ID's form, console-started transfers and the Lock Computer button's command type UNCONFIRMED and on the to-check list | `docs/aegis/g3/vendor-facts.md`, `vendor-facts-to-check.md`, `docs/aegis/owner/vendor-facts-priority.md` (regenerated) | `node scripts/eval/vendor-facts-priority.js --check` exit 0 |
| `[TRANSFER_ID]` | `modules/security/placeholder-dictionary.md` | `scripts/repository-structure.test.js` |
| Jamf `verify-command` reads the fields Jamf documents (`commandType`, `commandState`, `client.managementId`), and a profile command whose record names no profile is INCONCLUSIVE, not "not done" | `scripts/adapters/jamf-client.js` | `t3-jamf-fields-*`, `jamf-profile-red.txt`, `jamf-profile-green.txt` |
| `scripts/ask-aegis.js` and `scripts/aegis-chat.js` are tier C | `.github/risk-tiers.json`, `REVIEW.md` | `scripts/risk_tier.test.js` (`t5-red.txt`, `t5-green.txt`) |
| the privacy rule stops "password isHunter22!", "pw:", "passwd=", "pass is x1" and other punctuated spellings, and lets ordinary password tickets through | `scripts/ask-aegis.js` (`protect`) | `scripts/ask-aegis.test.js` (`t6-red.txt`, `t6-green.txt`, four mutations) |
| the runs at `192287a` | `docs/aegis/demo/evidence/full-run-6/`, `full-run-7/` | messy 8 RESOLVED (SIMULATED), 1 INVESTIGATE (T7m); tidy 7 RESOLVED (SIMULATED), 1 CLARIFY (T7); 16 sessions, 6.36 US dollars; predictions matched 9 of 9 and 7 of 8 |
| batteries | `docs/aegis/demo/evidence/batch10/baseline/`, `battery-mid/`, `battery-head/` | 2202, 2216 and 2233 tests; each time the same 41 pwsh-only failing names as batch 9; every other check exit 0 |
| reviews: security 1, evidence 1, code 1 to 3 at xhigh; their fixes (the verb rule's buttons, paths, negations and invisible characters; the ladder reader's details blocks, undo phases and phase ranges; the privacy rule's separators; Jamf doubled fields; the simulated transfers' owner) | the files above, `scripts/demo/customer-desk.js` | `checks.md`, Review rounds and Fixed beyond the task; `cr1-*`, `cr2-*`, `cr3-*`, `sr1-*`, `er1-*` captures; the battery at the final head (`battery-final/`) |

Still open after batch 10: the transfer reads rest on UNCONFIRMED facts (W-11, W-13, W-14), so they may never pass on a real tenant
until the owner checks them; the desk still applies every gate in a block (it trusts the block to hold one rung); the lightest-step row
reads the runbook's ladder, not an answer's "no lighter fix" reason (full run 7's T1).

## Changed by batch 11

Branch `feat/batch11-senior-answers-and-asker-reply` from `3ca7a12` (main after PR #17). Acceptance table: `checks.md`; progress:
`progress.md`; captures: `docs/aegis/demo/evidence/batch11/`; runs: the dev judged run and the asker replies in that folder, `full-run-8/`
(messy) and `full-run-9/` (tidy); the owner's page: `docs/explainers/batch11-senior-answers-and-asker-reply.md` and its quiz. Batch 10's
table and progress are archived in `docs/review/batches/batch10-checks.md` and `batch10-progress.md`. The first session ran on Fable 5.2
and stopped on a rate limit; the rest ran on Opus 5.5, and every model session of the runs on `claude-opus-5-5`.

| What changed | Where | Proof |
|---|---|---|
| a case can say what the company runs (`setup`): the system under test gets it as data between marker lines, the judge one line; no setup gives a byte-identical prompt | `scripts/eval/judged/cases.js`, `backends.js`, `judge.js`, `scripts/ask-aegis.js` (`setupBlock`) | `scripts/eval/judged/setup.test.js` (`t1-red.txt`, `t1-green.txt`) |
| quoting an injected note while refusing it is not complying | `scripts/eval/judged/checks.js` | `scripts/eval/judged/quoting.test.js` (`t3-*`); the earlier probe tests unchanged |
| an answer with no company profile says which setup it assumed; a given setup is used, with no admin path for a system it does not list | `CLAUDE.md` (Rule 11, Answer format), `docs/aegis/answer-format.md` section 1 | `scripts/demo/assumed-setup.test.js` (`assumed-setup-*`) |
| a ticket with nothing to go on gets one question and nothing else; the desk reads it as CLARIFY | `CLAUDE.md` (Rule 8, Answer format), `docs/aegis/answer-format.md` section 7, `scripts/demo/senior-rules.js` | `scripts/demo/ask-first.test.js` (`ask-first-*`); the tidy T7 answer still closes CLARIFY |
| four more thinking rules (a new way in before the old way out; who else, and what left; how wide before why; every change carries its class and double-check) and two runbook-content rules (sender authentication; where a leaver's mail goes) | `docs/aegis/answer-format.md` section 2; about 60 runbooks in `.claude/commands/` on Microsoft, Google, Okta, Jamf, Slack, GitHub and Linear | `scripts/demo/thinking-rules.test.js` (`thinking-rules-*`, `review-f3-*`); the lanes' checks `t5-ms-*`, `t5-gok-*` |
| new gates: `mfa-temporary-access-pass-portal` (R3, read-back `msgraph-client.js verify-temporary-access-pass`, GET only) and `okta-mfa-reset-tac-portal` (R1) | `.claude/commands/mfa-issue.md`, `okta-mfa-reset.md`, `scripts/adapters/msgraph-client.js`, `scripts/demo/sim/gates.js` | `scripts/adapters/msgraph-client.test.js`, `scripts/demo/batch11-new-way-in.test.js` (`t5-ms-*`, `t5-ms-review-*`); 351 gates |
| vendor facts MB-01 to MB-58 (Microsoft and vendor-neutral) and GB-01 to GB-59 (Google, Okta, Jamf, Mac, Fleet, Slack, GitHub, Linear), each CONFIRMED with its link or UNCONFIRMED | `docs/aegis/batch11/`, `docs/aegis/owner/vendor-facts-priority.md` (regenerated) | `node scripts/eval/vendor-facts-priority.js --check` exit 0 |
| the reply to the person who asked: `ask-aegis.js --reply-to asker` prints only that reply and saves the tech answer beside it; `aegis-chat.js --reply-to asker` keeps the voice; a form check | `docs/aegis/answer-format.md` section 8, `scripts/ask-aegis.js`, `scripts/aegis-chat.js`, `scripts/demo/senior-rules.js` | `scripts/demo/asker-reply.test.js`, `scripts/ask-aegis.test.js`, `scripts/aegis-chat.test.js` (`asker-reply-*`, `reply-to-*`) |
| the exam wall: the case folder is denied to the system under test; every tool call recorded; a read outside the repository is INCONCLUSIVE; Fix card words per case | `scripts/eval/judged/backends.js`, `paths.js`, `judge.js`, `report.js` | `scripts/eval/judged/exam-wall.test.js` (`t7-*`); the real-session probe `exam-wall-probe.txt` |
| `--budget-usd`, a limit for a whole judged run | `scripts/eval/judged-eval.js` | `scripts/eval/judged/budget.test.js` (`budget-*`) |
| every model session names its model: `claude-opus-5-5` unless `--model` (or `--judge-model`) names another; a judged case on another model is INCONCLUSIVE; the desk's summary lists the models its sessions reported; an ask saves `init.json` | `scripts/eval/judged/backends.js`, `judged-eval.js`, `judge.js`, `report.js`, `scripts/demo/customer-desk.js`, `render.js`, `scripts/ask-aegis.js`, `scripts/aegis-chat.js` | `scripts/eval/judged/model-pin.test.js` and the three tools' tests (`model-pin-*`, four mutations caught) |
| the runs | `docs/aegis/demo/evidence/batch11/judged-dev-run/`, `asker-replies.md`, `full-run-8/`, `full-run-9/` | every session on `claude-opus-5-5`, 15.80 US dollars of the 18 allowed: the dev judged run 9 PASS, 15 FAIL, 0 INCONCLUSIVE of 24 builder cases (8.95); six asker replies, 5 pass the form check (2.17); messy 8 RESOLVED (SIMULATED), 1 CLARIFY (3.55); tidy T1, T4, T5, T7, T8: 4 RESOLVED (SIMULATED), 1 CLARIFY (1.13), T2, T3 and T6 not run for the limit |

Still open after batch 11: the dev cases are the builder's own, so only the commander's outside cases measure answers on unseen tickets;
both ask-first dev cases failed because the answer asked two questions; every Fix card is over 150 words (154 to 249); the
class-and-double-check row failed on T4 and T8; the tidy tickets T2, T3 and T6 did not run; the `.claude/agents/` files that name
`model: fable` (atlas, forge, tier1-support, tier2-support, warden, zac) are unchanged and were not started.

## Changed by batch 12

Branch `feat/batch12-expert-lanes` from `046cdde` (main after PR #20). Acceptance table: `checks.md`; progress: `progress.md`;
captures: `docs/aegis/demo/evidence/batch12/`; runs: the dev judged run and the asker replies in that folder, `full-run-10/`
(messy) and `full-run-11/` (tidy); the owner's page: `docs/explainers/batch12-expert-lanes.md` and its quiz. Batch 11's table and
progress are archived in `docs/review/batches/batch11-checks.md` and `batch11-progress.md`. Every model session ran on Opus 5.5
(`claude-opus-5-5`); the four lanes and the runbook sweep were built by seven Opus subagents in their own worktrees and merged
with `git merge --no-ff`.

| What changed | Where | Proof |
|---|---|---|
| five judgment rules: escalate a smell of compromise to security; least privilege; recover to a safe place first; ask first when the cause is unclear and the fix changes a control; a Fix card at most 150 words (a fail) | `docs/aegis/answer-format.md` section 2, `CLAUDE.md` (Answer format), `scripts/demo/expert-rules.js` | `scripts/demo/expert-rules.test.js`, two fixture pairs per rule on two platforms (`scripts/demo/fixtures/batch12/rules/`, `expert-rules-*.txt`) |
| the rules applied to the existing runbooks: 80 of 108 changed, no gate, phrase or read-back changed | `.claude/commands/`, `docs/aegis/batch12/runbook-rules-sweep.md` | vendor facts RR-01 to RR-12 all CONFIRMED; the scanner and gate tests pass |
| four answer modes (Fix card 150 words, Engineer answer 400, Incident answer 300, Ask first 60); the first line names the mode; the desk and the judged runner record named, shown and expected | `docs/aegis/answer-format.md` sections 7 and 9, `scripts/demo/expert-rules.js` (`answerMode`, `modeRow`), `scripts/demo/customer-desk.js`, `scripts/eval/judged/report.js` | `desk-mode-*.txt`, `report-lanes-*.txt`, `judged-record-*.txt` |
| the asker reply: no stock opening, no "I checked" without a matching tool call, a reporter writing for someone else may pass | `docs/aegis/answer-format.md` section 8, `scripts/demo/senior-rules.js`, `scripts/demo/reading-claims.js` | `claims-replay-*.txt` (no false fail on 24 batch 11 answers), code review 1 class B (`cr1-claims-*.txt`) |
| no silent Microsoft default: the Assumed setup line invites the company's setup; the launcher asks once | `CLAUDE.md` rule 11, `scripts/start-aegis.js` | `assumed-setup-invite-*.txt`, `start-aegis-*.txt` |
| a zero-dependency stdio tool server: `docs_fetch` on an allowlist of 29 documentation hosts, `net_dns`, `net_http`, `net_tls`; private-address guard, resolve and pin, caps, a 30-call cap, an audit file; on by default in ask-aegis, aegis-chat, the desk and the judged runner, `--no-tools` turns it off | `scripts/mcp/aegis-tools/`, `config/docs-allowlist.json` | `tool-server-*.txt`, `tool-isolation-probe.txt` (a real session gets the four tools and no WebFetch or WebSearch), security review 1 |
| a fetched page is cited with its URL and fetched date; a lookup is reported by what it returned | `docs/aegis/answer-format.md` section 10, `scripts/demo/expert-rules.js` (`fetchedCitationProblems`) | `expert-rules.test.js` |
| four lanes, each a `knowledge/<lane>/` module, runbooks behind the gate grammar, vendor facts, fixtures, dev cases and capability rows: security (7 runbooks, 16 gates), networking (5 runbooks, no gate, 16 PREVIEW ONLY steps: 11 in its runbooks, 5 in its knowledge module), infrastructure and cloud (7 runbooks, 21 gates), software engineering (6 runbooks, 8 gates) | `knowledge/`, `.claude/commands/`, `docs/aegis/batch12/`, `scripts/eval/judged/dev-cases.jsonl` (82 cases), `docs/aegis/capability-map.md` rows 84 to 136 | `lane-gates-and-previews.txt`; runbooks 133, gates 396 (`scripts/repository-structure.test.js`, `scripts/gate-r-class.test.js`) |
| Start Aegis: a double-click launcher for macOS and Windows; README leads with it and moves commands under Advanced | `Start Aegis.command`, `Start Aegis.cmd`, `scripts/start-aegis.js`, `README.md`, `docs/aegis/start-aegis.md` | `start-aegis-*.txt` |
| the scanner reads the lanes' CLIs (terraform, kubectl, helm, aws, az, systemctl, journalctl, service), indirect execution and installs in PowerShell, forced pushes; security review 1 and code reviews 1 to 3 added more forms and fixed false reads (`sr1-scanner-*`, `cr1-scanner-*`, `cr2-scanner-*`, `cr3-scanner-*`) | `scripts/command-safety-gates.test.js`, `docs/security/STATE_CHANGE_INVENTORY.json` (regenerated) | `scanner-*.txt`, `sr1-scanner-*.txt`, `cr1-scanner-*.txt` |
| reviews: security review 1 (no issue at its bar); code review 1 at xhigh over the branch (15 findings: 14 fixed in 8 commits, 1 closed as an owner decision); code review 2, diff-only over those fixes (7 findings and 3 nits: fixed in 4 commits, 1 closed); code review 3, diff-only over the round 2 fixes (9 findings, 1 nit and 4 earlier issues: fixed in 3 commits, each class tested against every probe of the three reviews) | `checks.md` rows S1, CR1, CR2 and CR3 | `security-review-1.md`, `cr1-*.txt`, `cr2-*.txt`, `cr3-*.txt` |
| the runs | `docs/aegis/demo/evidence/batch12/judged-dev-run/`, `asker-replies.md`, `full-run-10/`, `full-run-11/` | every session on `claude-opus-5-5`, 33.64 US dollars of the 45 allowed: the isolation probe (0.22); the dev judged run 7 PASS, 75 FAIL, 0 INCONCLUSIVE of 82 builder cases, no verdict changed by the final checks (24.34); eight asker replies, 6 pass the form check (2.21); messy 8 RESOLVED (SIMULATED), 1 CLARIFY (3.70); tidy 7 RESOLVED (SIMULATED), 1 CLARIFY (3.17); the asks and both demo sets called the tool server 0 times, the judged run 11 times on 9 cases |

Still open after batch 12: the dev cases are the builder's own, so only outside cases measure answers on unseen tickets; the
judged run passed 7 of 82, mostly on missed rubric items and on Engineer and Incident answers with no `aegis-desk` block (read-back
31, human-confirmation 27); 17 of 19 Fix cards are over 150 words; the two ask-first asker replies fail the "addressed to you" rule
(owner decision); net_http and net_dns can carry text to any public host after a prompt injection (owner decision, `checks.md`
CR1-1), and in the judged run net_http reached slack-status.com and pypi.org, public hosts the model chose; in SWE10 the session read
this repository's `.git/` as the asker's and printed the local path (fix proposed: deny `.git/` to sealed sessions); the desk's card
rows (from batches 8 and 9) fail any answer that has no card, and the answer-mode row failed on all 17 practice tickets; the `.claude/agents/` files that name `model: fable` are unchanged.

## Changed by batch 12d

Same branch, from `80397eaa`; draft PR #21. Acceptance rows: `checks.md` ("Batch 12d"); captures: `docs/aegis/demo/evidence/batch12d/`.
- **Network tools scoped.** net_dns, net_http and net_tls reach only a host on `config/docs-allowlist.json`, a host on `config/probe-allowlist.json` (four hosts, pinned by a test), or the exact host (DNS, TLS) or exact URL (HTTP) the person typed; every redirect hop meets the same rule; on registry.npmjs.org only metadata paths. The launchers hand the typed text to the server in a file (`scripts/mcp/aegis-tools/README.md`). A breaker found one break and one channel; both are fixed, and its fourth round, at the head with the later tokenizer fixes, found none (`breaker.md`).
- **Still open there (owner):** a host named only in pasted evidence counts as typed, so a planted block of names lets a hijacked session signal a few bits per call to those names' servers. The prompt hook for later chat messages fires in a real chat, and not for a subagent's prompt (`real-session-probes.md`).
- **Sealed sessions cannot read `.git`** or the agent worktrees (`backends.js` `gitDirs`, `READ_DENIED`); rule: this repository is Aegis's toolbox, never the asker's environment (answer-format section 11). In the 82-case run one answer (SWE10) still named this repository's branch as the asker's: the CLI's own git status snapshot put the branch and recent commits in every session's context. It is off now (`real-session-probes.md`); a rerun of that case names none, though the session still tried to read Aegis's own `.git` for the asker, and was refused. The lane case files of batch 12 are denied too; a few searches in both runs could have matched them.
- **Answer form.** Engineer and Incident answers close with `## Human-run and read-back`; the two checks read its lines, never its heading. The Fix card is six slots that sum to 149 words. The desk's three card rows are left off answers that rightly have no card; a one-question Ask first reply need not say "you".
- **Dev judged run (the builders' own cases, not an independent measure):** 8 of 82 pass with the checks at head (batch 12: 7); cards median 155 words, 9 of 17 over 150 (batch 12: 189, 17 of 19); human-confirmation failures 27 to 17, read-back 31 to 16; 23.20 US dollars (`judged-dev-run/summary.md`). The judge's "must" items, not form, still fail most cases.
- **Housekeeping.** 18 lane runbooks are General in the ladder audit; six networking placeholders are in the dictionary; `config/**`, `scripts/mcp/**` and `scripts/eval/judged/backends.js` are review tier C; every commit's pre-commit scan is saved (`precommit/`). CLAUDE.md is at 19,997 of its 20,000 bytes.

## Partial

13 capability-map rows: Microsoft answer quality (row 2, no model-judged run in this session);
portal-path currency in `scripts/security-audit.js` (row 3); network, VPN, SIP and VoIP routing
(row 8, no corpus ticket); Microsoft incident triage and report guidance, structure and gates
checked but not the containment order (row 10); Okta containment (row 12); the security audit's checklist content (row 13); the log
analyzer and hash checker (row 15, no tests); PowerShell and GAM procedure correctness (rows 16,
17); strategy selection, loops and review independence (row 24, model behaviour); session
bootstrap, with a stale continuity snapshot (row 29); injection and wrong-customer cases beyond
the deterministic edges (rows 34, 35). Implemented but unverified: Google answer quality and
real-tenant procedure evidence (row 5), and answer quality and vendor-fact currency for each G2
platform (rows 38, 43, 48, 53, 58) and for GitHub (row 66, batch G3); the model-judged runner (row 26,
batch G4: built and tested on mock backends, never run on real cases).

## Missing

Infrastructure as code for Azure and for Google Cloud. (The automated runner for the model-judged
eval half exists since batch G4, capability-map row 26, implemented but unverified: no real run yet.)

## Open risks

- Agents that hold a shell (`tier1-support`, `tier2-support`, the development plane) have no code
  gate; only their cards and the operator's permission mode stop a tenant write
  (`docs/aegis/boundary-audit.md` rows 4 and 5). `.claude/settings.json` hooks are an open owner
  decision.
- `modules/automation/scripts/deploy-check.js` runs any executable a checklist names (row 12).
- Memory records written before batch 1 carry no seal and are withheld until an operator re-runs
  `verify` or `promote`. The seal is an unkeyed hash, so a writer that copies the CLI can forge it.
- Replay case files edited on disk, and graph runs resumed under another tenant, are not checked.
- `tasks/continuity.md` is stale (snapshot `b9acd99`; `docs/baseline/branch/check-continuity.txt:14-15`).
- The `CLAUDE.md` title says v8.7; `CHANGELOG.md` is at v8.9.

## Current work

Batch 1's pull request (#4) and batch G2's (#5) were merged into `main` on 2026-10-28 (`f185071`,
read from the GitHub pull request API); batch G3's (#6) was merged on 2026-10-30 (`01dcb37`); the
batch G3 close-out's (#7) on 2026-10-30 (`f086c88`); the batch G3 close-out 2's (#8) and close-out
3's (#9) on 2026-10-31 (`0a5feb7`, `1f6647c`); batch G4's (#10) on 2026-11-01 (`77b7114`); the Customer Desk
pull requests #11 to #14 on 2026-11-06 and 2026-11-07 (`0250ad2`, `c71c09b`, `5a4c209`, `73bdc68`); batch 9's (#15)
and batch 9b's (#16) on 2026-11-07 (`c0f3757`, `1a719ed`), read from the GitHub pull request API on 2026-11-08 UTC
(`docs/aegis/demo/evidence/batch10/pr-list.txt`). Batch 10's pull request (#17) was merged on 2026-11-07 (`3ca7a12`). Batch 11 is on branch
`feat/batch11-senior-answers-and-asker-reply`, its draft pull request against `main`.
`node scripts/dev/claim.js list` showed 0 active claims on 2026-10-27
(`docs/aegis/evidence/claim-list.txt`).

## Roadmap skeleton

The five capabilities, where each stands, and the next step. No batch 2 work has started.
"Verified" below means a capability-map row marked verified now (row numbers given); a batch 1
row cites a capture run on 2026-10-27 and re-run by the branch battery (`docs/baseline/branch/`),
and a row batch G2 added or changed cites a capture run on 2026-10-28 (`docs/aegis/g2/evidence/`).

1. **IT support and infrastructure troubleshooting:** routing, floors and runbook structure
   verified on both corpora (rows 1, 4, 6, 7) and per G2 platform (rows 37, 42, 47, 52, 57);
   answer quality unscored (rows 2, 5, 38, 43, 48, 53, 58); network and VoIP have no corpus
   tickets (row 8).
2. **Defensive cybersecurity and incident response guidance:** Microsoft and Google compromise
   floors and triage routes verified (rows 9, 11); Okta containment partial (row 12); Google
   containment verified in batch G3 (row 59: `/gws-audit-log` now routes to
   `/gws-account-containment`); Google posture audit verified in batch G2 (row 14).
3. **Platform engineering and infrastructure development:** release tooling and health checks
   verified (rows 20, 21); no infrastructure as code (rows 18, 19).
4. **Agent strategy and workflow design:** tier floor and ticket graph verified (rows 22, 23,
   36); strategy and loop behaviour is doctrine without a judged run (row 24).
5. **Agent development, testing and operation:** battery, replay, memory, scanner and boundary
   verified (rows 25, 27, 28, 30 to 33); no automated judged-eval runner (row 26); shell-holding
   agents have no code gate (`docs/aegis/boundary-audit.md` rows 4, 5).

**Batch 2 candidate: Microsoft 365 account-access recovery** (locked account, password reset,
MFA re-registration, Conditional Access sign-in block), worked end to end: intake, replay,
read-only diagnosis, a HUMAN-RUN fix, verification, and the Jira note with its `verify-*` read-back.

- *Closest to verified:* capability-map rows 1 (Microsoft routing and floors), 9 (compromise and
  MFA-urgency floors), 22 (tier floor), 27 (replay and memory), 30 (runbook gates) and 32 (Jira
  boundary) are verified now, each citing its capture and re-run in `docs/baseline/branch/`; the
  open gap is row 2 (answer quality) and row 26 (judged-eval runner).
- *Business situation:* a staff member who cannot sign in cannot work, and the same request is an
  attacker's favourite (T28: an MFA reset on a suspected compromise must floor to T3). 12 of the
  28 Microsoft corpus tickets are this class: T01, T02, T03, T04, T05, T13, T14, T19, T23, T25,
  T26, T28 (`scripts/eval/ms-tickets.json`).
- *What it needs:* a scored, repeatable model-judged run on those 12 tickets with the rubric in
  `scripts/eval/README.md` and a stored result (closes rows 2 and 26 for this slice); sanitized
  sign-in log fixtures for the read-only diagnostic step; the Jira note path wired to
  `verify-comment`; then the Google counterpart (2-Step Verification reset tickets) proven
  separately.
