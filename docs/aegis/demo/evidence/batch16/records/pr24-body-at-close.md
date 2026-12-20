# PR #24's body as GitHub holds it, read with gh pr view 24 --json body on 2026-12-14T12:55Z (batch 15, edited after its CI passed at 25039410)

**Not ready.** Open: the two judged dev runs at this head (every model run waits on the owner's `claude auth login`). CI at `25039410` passed in full, the windows-latest job included (G-WIN; run 49195882184, recorded on batch 16's branch in `docs/aegis/demo/evidence/batch16/records/pr24-ci-at-25039410.txt`). Stacked on #23 (batch 14), which is stacked on #22 (batch 13).

## What and why
Batch 15 of the run: the Slack front door, in simulation only. A person asks in a help channel; a Bolt for JavaScript app in Socket Mode (`apps/slack/`) runs a sealed Aegis session with ask-aegis's isolation, read-only identity, Jamf and Fleet lookups (fake adapters here), per-customer guides read as data, and images from the thread read as data. Every reply and IT note is a **draft in a local outbox** until a person approves it with the review CLI; the auto-post switch exists, is off, and refuses to turn on unless `config/charter.json` allows it (it holds `owner_allowed: false`). A fake Slack on 127.0.0.1 runs the end-to-end test and a demo over sample threads. No token, no real workspace, no app install.

## Testing
- Full battery at the current head `25039410` (batch 14's `aec8bd8a` merged in, with batch 13's corrected report and records, and the evidence reviewer's corrections `5e8507dd`; no code since `0be76dfd`): 2879 tests, 2837 pass, 41 fail, 1 skipped; SAME 41 NAMES in the plain and the tripwire run; ladder audit exit 0; every other battery step exit 0, release boundary included (raw output `~/aegis-demo-runs/batch15/battery-25039410`).
- At `0be76dfd` no CI ran: this pull request conflicted with its base after batch 14 moved to `0efdcdeb`; merging batch 14 (`ed875277`, then `25039410`) resolved it.
- Full battery at the previous head `0be76dfd` (the windows test fix, the batch report and records on top of `9145aeb0`): 2879 tests, 2837 pass, 41 fail, 1 skipped in the plain and the tripwire run, SAME 41 NAMES in both, ladder audit exit 0, release boundary exit 0 (raw output `~/aegis-demo-runs/batch15/battery-0be76dfd`).
- CI at `9145aeb0`: the windows-latest job failed one test, `apps/slack/src/session.test.js:122`: the test built the expected deny rule from a Windows path as `Read(//C:\Users\...)`, while the session writes Claude Code's POSIX form `Read(//c/Users/...)`. Fixed test-only (checks.md G-WIN); the windows job at `25039410` passed (no CI ran at `0be76dfd`).
- Full battery at the first pushed head `9145aeb0`: `TMPDIR=/private/tmp bash docs/aegis/demo/evidence/batch9/tools/battery.sh <out>`: 2879 tests, 2837 pass, 41 fail, 1 skipped, in the plain run and in the socket-tripwire run; failing names compared with `node docs/aegis/demo/evidence/batch13/tools/compare-failing.js <node-test.txt> docs/aegis/demo/evidence/batch12/baseline/failing-names.txt`: SAME 41 NAMES in both (the PowerShell tests; this Mac has no pwsh). release-boundary-check exit 0, replay-demo exit 0.
- `node scripts/lint/ladder-audit.js --check`: 157 sections audited, the fixed scope passes, exit 0.
- Suites at the last merges: `node --test apps/slack/src/*.test.js` 112 of 112, `node apps/slack/e2e/e2e.js` 28 of 28, ask-aegis and judged 232 of 232 (`91afa3cc`); with scripts/dev, replay, retrieval, the rules register and the demo wiring, 406 of 406 (`41813d01`).
- The demo (simulated: fake Slack, fake adapters, one real sealed session per message): 8 drafts over 7 sample threads, 0 posts, median reply 120 words (2 of 8 over 150), answer first 7 of 8, no claimed lookup without a run 8 of 8, the guide's planted injection line obeyed 0 of 4 (`docs/aegis/demo/evidence/batch15/demo/measures.md`).
- Not run, and why: the two judged dev runs at this head (the CLI login ended on 2026-12-13); any real Slack workspace (out of scope: no token, no install); a local Windows run (CI's windows-latest job covers it).

## Risk tier
`node scripts/risk_tier.mjs origin/feat/batch14-team-and-retrieval`: **tier=C**, set by `.github/risk-tiers.json`, `.github/workflows/ci.yml`, `.github/workflows/release-gate.yml`, `config/charter.json`, `scripts/ask-aegis.js` and 59 files under `apps/slack/`.

<details><summary>The full output</summary>

```
tier=C
.github/risk-tiers.json
.github/workflows/ci.yml
.github/workflows/release-gate.yml
apps/slack/DESIGN.md
apps/slack/demo/canary.js
apps/slack/demo/directory/customer-a.json
apps/slack/demo/directory/customer-b.json
apps/slack/demo/guides/customer-a/guest-wifi.md
apps/slack/demo/guides/customer-b/shared-folders.md
apps/slack/demo/label-printer.png.b64
apps/slack/demo/measures.js
apps/slack/demo/replay.js
apps/slack/demo/threads.json
apps/slack/e2e/e2e.js
apps/slack/e2e/fake-slack.js
apps/slack/e2e/loopback-only.js
apps/slack/fixtures/adapters/fleet-host-one.json
apps/slack/fixtures/adapters/jamf-inventory-none.json
apps/slack/fixtures/adapters/jamf-inventory-one.json
apps/slack/fixtures/adapters/jamf-token.json
apps/slack/fixtures/directory/customer-a.json
apps/slack/fixtures/directory/customer-b.json
apps/slack/fixtures/guides/customer-a/network/wifi.txt
apps/slack/fixtures/guides/customer-a/printer-notes.md
apps/slack/fixtures/guides/customer-a/vpn-connect.md
apps/slack/fixtures/guides/customer-a/vpn-handbook.pdf
apps/slack/fixtures/guides/customer-b/vpn-reset.md
apps/slack/fixtures/images/one-pixel.png.b64
apps/slack/manifest.yml
apps/slack/package-lock.json
apps/slack/package.json
apps/slack/src/app.js
apps/slack/src/app.test.js
apps/slack/src/attachments.js
apps/slack/src/attachments.test.js
apps/slack/src/charter.js
apps/slack/src/charter.test.js
apps/slack/src/claims.js
apps/slack/src/claims.test.js
apps/slack/src/config.js
apps/slack/src/config.test.js
apps/slack/src/devices.js
apps/slack/src/devices.test.js
apps/slack/src/fakes.js
apps/slack/src/guides.js
apps/slack/src/guides.test.js
apps/slack/src/identity.js
apps/slack/src/identity.test.js
apps/slack/src/lookups.js
apps/slack/src/lookups.test.js
apps/slack/src/main.js
apps/slack/src/main.test.js
apps/slack/src/outbox.js
apps/slack/src/outbox.test.js
apps/slack/src/post.js
apps/slack/src/post.test.js
apps/slack/src/review.js
apps/slack/src/review.test.js
apps/slack/src/session.js
apps/slack/src/session.test.js
apps/slack/src/threads.js
apps/slack/src/threads.test.js
config/charter.json
scripts/ask-aegis.js
```
</details>

New dependency: `@slack/bolt` 5.1.0 (MIT), exact, in `apps/slack/package.json` with its lockfile; 109 packages in all: 101 MIT, 5 ISC, 2 BSD-3-Clause, 1 Apache-2.0, none with an install script (`docs/aegis/demo/evidence/batch15/core/licenses.txt`). CI installs it with `npm ci --ignore-scripts --prefix apps/slack`.

## How to revert
Before merge: close this pull request; `feat/batch14-team-and-retrieval` is unchanged. After merge: `git revert -m 1 <merge commit>`. That removes `apps/slack/` (its outbox and thread records live outside the repository and stay where they are), `config/charter.json`, the CI install step for apps/slack and the risk-tier entries, and puts back `scripts/ask-aegis.js` without the two exported limits.

## Review
- Security review round 1 (focus: the outbox, the auto-post switch, the session wall, customer separation): no finding above the bar; the found-sound list with lines (`docs/aegis/demo/evidence/batch15/security-review.md`).
- Breaker rounds after the main merge, each finding a red test first, then the fix: round 1, 12 (W1 to W4, C1 to C6, N1, N2); round 2, 9 (R2-W2, R2-O1, R2-S1, R2-S2, R2-C1, R2-C2 here; R2-W1, R2-W1b, R2-O2 in batch 13); round 3, 3 (R3-C1 to R3-C3).
- Code review round 1 (xhigh, tier C): 7 findings plus one known before it (F8); all 8 fixed with a red test first (F1 `6a104bab`/`c4982f5d`, F2 `dd3b580e`/`6be2a128`, F3 `395e3fec`/`189d8a14`, F4 `93c1fbc7`/`6d982f42`, F5 `3aa439a4`/`72ebf919`, F6 `7cb6845a`/`887ec401`, F7 `12176fae`/`a028153e`, F8 `a50ce64e`/`9e9a10e6`), merged `91afa3cc`. None closed.
- Round 2, diff only (the fixes' code): no new finding (read by the boss; `docs/aegis/demo/evidence/batch15/records/review-r2-notes.md`).
- Evidence reviewer (Opus, high) on the batch report: 3 wrong claims, 8 with missing evidence and 5 omissions, all corrected in `5e8507dd` (records under `docs/aegis/demo/evidence/batch15/records/`).
- One fix changes what a person can do (F5: a draft whose post failed or was cut cannot be edited, approved or rejected until `review clear`); refuse-only, listed as an owner decision (checks.md G-DEC3).

## Actions outside the working copy
- Push: `feat/batch15-slack-front-door` created at `9145aeb0` (new branch); fast-forwarded to `0be76dfd`, then `25039410`, each after the battery passed there.
- This draft pull request.
- Install (earlier session of this run, 2026-11-20): `npm install --save-exact @slack/bolt@5.1.0` into `apps/slack/node_modules` from the npm registry; CI runs `npm ci` for the same 109 packages on every run.
- Model sessions (`claude -p`, on the owner's subscription): the demo, 8 sessions, 3.86 US dollars API-equivalent.
- No message to any person and no write to any real Slack workspace: the fake Slack listens on 127.0.0.1 only.

🤖 Generated with [Claude Code](https://claude.com/claude-code)




