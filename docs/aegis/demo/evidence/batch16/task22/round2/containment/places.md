# Places that state or imply the order of containment

Old order: end the sessions, then reset the credential. New order: close the way in (reset, or block or suspend), then end the sessions straight after. The vendor pages are in `knowledge/security/sources.md`, "Read on 2026-12-19".

## Changed

| Place | What changed |
|---|---|
| `knowledge/security/decision-trees.md` tree 3, question 3 | The two light steps in the new order; the new password is handed over later |
| `knowledge/security/decision-trees.md` tree 4 | Seven steps become six: the old step 5 (block or suspend) joins step 2, close the way in. A table says what differs in Entra, Okta and Google |
| `knowledge/security/method.md` step 4 and the deciders table | The order and its reason; the reset row stands above the session row, deciders and costs kept |
| `knowledge/security/escalation.md` SEV-3 row, the "never waits" rule, the example | The same two light steps in the new order; the example shows a reset not handed over yet |
| `knowledge/security/failure-catalog.md` entries 1, 3 and 12 | 1 and 3: the order. 12: "the way in was still open" is now the first likely cause, so the later causes moved by one; entry numbers kept |
| `knowledge/security/safe-changes.md` Identity | The reset and the suspension stand first. The reset's stop condition (no verified channel yet) is kept; while a takeover is contained it holds the hand-over, not the reset |
| `knowledge/security/README.md` runbook table | Two lists of gates put in the new order |
| `knowledge/security/sources.md`, `docs/aegis/batch12/vendor-facts-security.md` | Twelve pages and SV-80 to SV-93; SV-59 now names Phase B |
| `.claude/commands/identity-compromise.md` | Phases moved: B close the way in (the old C and E), C end the sessions (the old B), D unchanged, E new way in (the old F), F who else (the old G). Every reference in the file follows |
| `.claude/commands/security-alert-triage.md` | The session gate moved from step 1 to step 2, under the reset or the block; verdict line and checklist follow |
| `.claude/commands/incident-triage.md` Phase D, risk warning | Account row turned round; the mailbox row now comes after the account row |
| `.claude/commands/phishing-bec.md` fast path 4, Phase D | The order; fast path 4 sent the tech straight to the removal phase and now starts at Phase A |
| `.claude/commands/okta-mfa-reset.md` risk warning | The order |
| `.claude/commands/ransomware-first-hour.md` Phase D | The block is now in Phase B of `/identity-compromise` (was E) |
| `docs/aegis/capability-map.md` row 87 | The order, "Phases A to F", the new facts |
| `docs/aegis/ladder-audit.md` | Generated again: two line numbers moved, no verdict changed |
| `scripts/demo/fixtures/batch12/security/incident-good.md` | The "good" sample answer showed the old order; its verdict and every assertion on it are unchanged |

## Left, with the reason

| Place | Why |
|---|---|
| `knowledge/security/reading-evidence.md` | Says what a log means; states no order |
| `knowledge/security/failure-catalog.md` entry 4 | Points to the full order and does not restate it |
| `knowledge/security/failure-catalog.md` entry 11, `/mfa-issue`, the lost device playbooks in `modules/security/incident_response.md` | A lost device: no credential step is given; Google's page also answers a lost device with the sign-in cookies |
| `.claude/commands/gws-account-containment.md` | Suspends first, which is Google's own first step and ends the sessions by itself (SV-86) |
| `.claude/commands/gws-password-reset.md`, `password-reset.md`, `okta-user-lifecycle.md` | The reset already stands before the session step |
| `.claude/commands/email-to-spam.md` | Already password, then sessions, then rules |
| `.claude/commands/offboard.md`, `gws-offboard.md`, and IR-01 and the other account playbooks in `modules/security/incident_response.md` | The sign-in is blocked or disabled before the sessions are revoked |
| `.claude/commands/leaked-key.md` | Revoke or rotate first; its role-session step has no password, and no AWS page was read on the order |
| `.claude/commands/oauth-app-review.md` | An app grant; a reset does not stop it and no session step is given |
| `docs/aegis/answer-format.md` | "Lightest fix first" is about a symptom, and rule a names no order; nothing to turn round |
| `docs/aegis/capability-map.md` rows 12, 91 and 92 | Name the runbook or Phases B to D, which still hold |
| `docs/aegis/batch12/lanes/`, `docs/aegis/g2/`, `g3/`, `owner/`, `docs/review/` | Records of earlier batches |
| `scripts/demo/step-ladder.js` | The desk's "lightest step first" row fails an Okta answer that names the reset gate first (below); a scoring rule is not changed to make an answer pass |
| `apps/slack/`, `docs/aegis/slack/`, `docs/aegis/rules-register.md` | Another builder's. The old order is in `SLACK_REQUEST`, `apps/slack/src/contract.js` line 351 |
| Dev cases and threads | Not opened, as asked |

## The desk's "lightest step first" row, both orders, against the runbooks after the change

    pass  entra cloud, reset then sessions: the first change, password-reset-cloud-portal, is not a reset, wipe, erase, delete, re-register or R3 change
    pass  entra cloud, sessions then reset: the first change, security-session-revoke-portal, is not a reset, wipe, erase, delete, re-register or R3 change
    pass  entra synced, reset then sessions: the first change, password-reset-synced-portal, is not a reset, wipe, erase, delete, re-register or R3 change
    pass  entra block then sessions: security-account-block is heavy, and its runbook section lists no lighter admin step before it
    fail  okta, reset then sessions: the first change is okta-user-lifecycle-reset-password-portal, a heavy one, while its runbook section "Phase B: Reset the password (R2)" lists okta-user-lifecycle-unlock-preview first
    pass  okta, sessions then reset: the first change, okta-user-lifecycle-clear-sessions-portal, is not a reset, wipe, erase, delete, re-register or R3 change
    pass  okta, suspend: the first change, okta-user-lifecycle-suspend-portal, is not a reset, wipe, erase, delete, re-register or R3 change
    pass  google, reset then cookies: gws-password-reset-password-portal is heavy, and its runbook section lists no lighter admin step before it
    pass  google, suspend then reset: gws-account-containment-suspend-portal is heavy, and its runbook section lists no lighter admin step before it
