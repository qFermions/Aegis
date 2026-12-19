---
description: Okta user lifecycle for one user: states, and gated suspend, unsuspend, deactivate (R3), delete (R3), activate, password reset (R2) and clear sessions; what Okta deprovisioning does to the Google account. Offboarding starts here, Okta first. Placeholders only.
disable-model-invocation: true
---

# /okta-user-lifecycle

> **Execution boundary:** Read-only diagnostics remain available. Every state-changing line below is a non-executing preview unless an immediately adjacent `SAFETY GATE` names the target, effect, scope, reversibility, and exact confirmation. Unmarked mutations must move to a separate reviewed runbook before execution; do not click, paste, or run them from this command. Aegis advises; a human administrator runs every step (HUMAN-RUN).

CRITICAL: Do NOT ask for employee details, names, emails, or any PII. Deliver the FULL procedure IMMEDIATELY using only placeholders.

**Placeholders:** `[UPN]` (the user's Okta username) · `[USER_ID]` (their Okta user ID, starts `00u`; the connector read-backs write the same value as `[OKTA_USER_ID]`) · `[NOT_BEFORE]` (the UTC time in ISO 8601, such as `2026-10-28T09:00:00Z`, written in the ticket just before a change) · `[USER@DOMAIN.COM]` (their Google account) · `[TEMP_PASSWORD]` (a temporary password handed over out of band) · org values from the `[@Aegion_*]` dictionary (`modules/security/placeholder-dictionary.md`).

**Change record (R2 and R3 gates):** before a gate whose reversibility is R2 or R3 and that has a read-back named for it below, open its change record with `node scripts/audit/change-record.js open` (this runbook as `--command`, the gate's id as `--gate`, and the read-back that proves it as `--read-back`, such as `okta:verify-status --status DEPROVISIONED`), then record the ticket's approval with `approve`. The id it prints is `[CHANGE_ID]`. That gate's read-back below passes `--change [CHANGE_ID]`: it refuses to read until the change is open for that read-back and approved, and only a read-back run that way can be linked to the change with `change-record.js link` (`scripts/audit/README.md`). Name the read-back with the flags on its line below that change what its pass means, such as `okta:verify-status --status DEPROVISIONED`, and run the line with the same flags: a read with other flags is refused under the change and never counts for it. A gate with no read-back named for it below takes no change record (`open` refuses it): its proof is the read its own step names. A read-back whose line has `--not-before` is named with it and no value, such as `okta:verify-password-reset --not-before`, and is run with `--not-before` at or after the approval's time, which `approve` prints: a read bounded earlier never proves the change (batch G4).

## ⚠️ Admin / safety gate

- **Deactivate and delete are R3.** Deactivation removes every app assignment, deprovisions apps with deprovisioning enabled (which can destroy app data such as email or files) and permanently deletes the password; deletion is permanent and needs a deactivated user first. An offboarding that spans Okta, Google and devices is a destructive multi-system plan: route it through an independent, out-of-session review before Phase F runs.
- **Suspend is the reversible containment.** It keeps app and group assignments and is undone by unsuspend. Reach for it when the ticket says "while HR reviews" or "on leave".
- Every state change below has its own exact-phrase gate. A phrase never carries into a later phase; "yes" is never a confirmation.
- Every change phase ends with a read-only connector read-back (`scripts/adapters/okta-client.js`: GET only, it cannot change anything in Okta). A read-back proves a change only against the pre-state Phase A recorded: a user who already read SUSPENDED passes `verify-status --status SUSPENDED` with nothing changed.
- Not done until every read-back in the final checklist passes.
- **A smell of compromise, or a leaver on bad terms** (answer-format section 2, rule a): sign-ins or pushes the user did not make, a password reset nobody asked for, or a leaver dismissed for cause. Suspend (Phase D) is the containment, and the escalation goes to the security lead or the security on-call with it (they need who it is, what was seen and when, the apps the user holds, and the System Log entries). Nothing is deactivated or deleted before they have looked, so the evidence and the app data are kept.

## Inputs needed

- `[UPN]` and `[USER_ID]`; `[USER@DOMAIN.COM]` when the Google side matters.
- For the connector: `OKTA_ORG_URL` set to `[@Aegion_OKTA_ORG_URL]` as a bare hostname, and the read-only service app's `OKTA_CLIENT_ID` and `OKTA_PRIVATE_KEY` exported from the secret manager, never pasted into a ticket. It asks for the four Okta read scopes only and refuses a token that also grants a write scope. Without `--execute` a command prints its planned GET and sends nothing.
- The intended end state: Suspended (temporary), Deactivated (leaver), Deleted (after retention), or Active again.
- Whether the user is Okta-sourced or AD-sourced (delegated authentication changes what a password reset does).
- The Google Workspace integration's deactivation options: **[org gap: read them in Phase A before Phase F]**.
- Whether the user holds a Google super admin role (super admins bypass Okta SSO).

## Okta user states (API status and Admin Console label)

| API status | Admin Console label | What it means |
|---|---|---|
| STAGED | Staged | created, activation not started or an admin action is pending |
| PROVISIONED | Pending user action | activated, but the user has not clicked the activation email or set a password |
| ACTIVE | Active | normal |
| RECOVERY | Password reset | an admin requested a password reset; the user cannot sign in until they finish it |
| PASSWORD_EXPIRED | Password expired | the user must change the password before apps open |
| LOCKED_OUT | Locked out | too many failed sign-ins under the sign-on policy |
| SUSPENDED | Suspended | an admin suspended the user; no app, Admin Console or dashboard access; app assignments unaffected |
| DEPROVISIONED | Deactivated | an admin deactivated the user; all app assignments removed, password permanently deleted |

## What each action does

| Action | What happens | What is kept | Undo |
|---|---|---|---|
| Suspend (Phase D) | sign-in stops; every active Okta session ends | app and group assignments (reinstated on unsuspend); the profile stays editable | unsuspend (Phase E) |
| Unsuspend (Phase E) | the user returns to Active with their memberships | everything | suspend again |
| Deactivate (Phase F) | sessions end; every app assignment is removed; apps with deprovisioning enabled are deprovisioned; admin roles are revoked; the password is permanently deleted | group memberships; enrolled authenticators | activate (Phase G); apps may need re-assigning and the user sets a new password |
| Delete (Phase H) | permanent; only on a deactivated user; removes factors, group memberships, linked objects and the Universal Directory record; the username can be reused; customer data purged in 30 days | nothing | none |
| Reset password (Phase B) | an emailed link valid one hour, or a temporary password; the API moves the user to RECOVERY until they finish | everything else | a new reset |
| Clear user sessions (Phase C) | every Okta identity-provider session ends; optionally tokens for logout-enabled apps and Okta API tokens; sessions already created inside web or native apps are not cleared | everything | none needed: the user signs in again |

Activate and reactivate are two different API calls: **activate** works on STAGED or DEPROVISIONED users; **reactivate** only on PROVISIONED or RECOVERY users and restarts an unfinished activation. In the Admin Console, **Activate** moves Staged, Suspended or Deactivated users to Active and emails the user.

## What Okta deprovisioning does to the Google account

- With **no deactivation options** selected on the Google Workspace integration, deactivating the Okta user **suspends the Google account**.
- The options change that: **Do not suspend user** keeps the Google account active (you then suspend it yourself in Google), **Remove all G Suite licenses** and **Remove all G Suite Roles** strip licences or roles. Okta recommends enabling user deactivation/reactivation so Google users are deactivated when they are deactivated in Okta or AD. The options sit under **Deactivation** on the integration's Edit User Assignment (or Edit Group Assignment) page. Which options `[@Aegion]` has selected is an **[org gap: read them in Phase A]**.
- **A Google super admin bypasses Okta SSO** and can sign in directly to the Google Admin console; check admin roles before trusting the Okta deactivation alone.
- Offboarding starts here (Okta first). The Google side (contain, transfer Drive and Calendar, suspend or delete) is `/gws-offboard`.

## A leaver: the mail, what keeping the account costs, the window before deletion

A leaver's plan answers three questions in the ticket before Phase F (answer-format section 2, the offboarding rule).

- **Where the person's mail goes, and for how long.** Okta holds no mailbox. The mailbox is in Google Workspace, and `/gws-offboard` decides who receives the mail and until what date (its section "Mail, cost and the restore window"). Decide it before Phase F: with the integration's default options, deactivating the Okta user suspends the Google account, and a suspended Google account receives no new mail.
- **What keeping the Okta account costs, against the alternatives.** A deactivated user keeps its profile, its group memberships and its enrolled authenticators, and Phase G brings it back (some apps may need to be assigned again). Okta's deactivation page does not say what a deactivated user costs: **[org gap: whether deactivated users count toward the Okta licence; read the contract]**. A deleted user cannot come back.
- **The window before deletion.** Okta has no restore window after a delete: its page says "When you delete a user account, you can't undo the deletion", and Okta starts the permanent deletion of the customer data in 30 days. The window is the Deactivated state itself: the account stays Deactivated for as long as the retention decision says, **[org gap: how long a leaver stays Deactivated before Phase H]**, and the ticket names the date.

## Fast path

1. Phase A: read status, apps, and the Google integration's deactivation options (R0).
2. Phase B: password reset (R2 gate), including the "reset email never arrives" checks.
3. Phase C: clear user sessions (gate) when a sign-out everywhere is needed.
4. Phase D / E: suspend (R2 gate) and unsuspend (R2 gate).
5. Phase F: deactivate (R3 gate). **WAIT UNTIL** Google reflects the provisioning result.
6. Phase G: activate a deactivated user (gate) when someone returns.
7. Phase H: delete only after deactivation, the retention decision and the independent review (R3 gate).

**Every change, its class and its double-check** (answer-format section 2, "Every change carries its class and its double-check"; the class is each gate's own Reversibility line, and a joiner, mover or leaver plan lists the rows it uses):

| Phase | Change | Class | Double-check |
|---|---|---|---|
| B | reset the password, gate okta-user-lifecycle-reset-password-portal | R2 | the password-reset read-back passes against the `[NOT_BEFORE]` written before the click |
| C | clear the user's sessions, gate okta-user-lifecycle-clear-sessions-portal | R1 | no change record; the sessions-cleared read passes against `[NOT_BEFORE]` |
| D | suspend, gate okta-user-lifecycle-suspend-portal | R2 | the status read-back passes with SUSPENDED |
| E | unsuspend, gate okta-user-lifecycle-unsuspend-portal | R2 | the status read-back passes with ACTIVE |
| F | deactivate, gate okta-user-lifecycle-deactivate-portal | R3 | the status read-back passes with DEPROVISIONED, and the Google status is read |
| G | activate, gate okta-user-lifecycle-activate-portal | R1 | no change record; the status read shows PROVISIONED, then ACTIVE once the user finishes the activation email |
| H | delete, gate okta-user-lifecycle-delete-portal | R3 | no connector read proves a deletion: the People page no longer lists the user |

## Phase A: Read first (R0)

**Purpose:** know the current state and the downstream effects before choosing a phase.

- Okta Admin Console → Directory → People → `[UPN]` → read **Status**, the primary and secondary email, and the **Applications** tab (which apps are assigned and which provision).
- Okta Admin Console → Applications and Resources → Applications → the Google Workspace integration → **Assignments** tab → the user's row → **Edit** → read the **Deactivation** options on the Edit User Assignment page, then leave the page without saving (Phase F depends on them).
- Okta Admin Console → Reports → System Log → search for `[UPN]` → read the recent lifecycle and sign-in events.
- Google side: Admin console → Directory → Users → `[USER@DOMAIN.COM]` → read the status and whether the user holds an admin role.

**When the ticket says Okta, or an app behind it, is down or cannot be reached** (answer-format section 2, "How wide before why"), fix the scope before the cause, together with Okta's own status page, and before any phase below:

- **How wide (R0):** one person or everyone; one site or every site; Okta only, or other internet services too. Then read Okta's status page (status.okta.com) for an incident on the org's cell. An incident that matches the scope is the answer: no password reset or session clear fixes it.
- **No Okta incident: the network and name-resolution path come before the account.** From an affected machine, check that `[@Aegion_OKTA_ORG_URL]` resolves and opens, and that another site opens on the same network, then on another network or off the VPN (`/wifi-issue`, `/lan-wan`, `/vpn-check`).
- **Only then the account:** a clean path and a scope of one person is this runbook: read the Status above and the System Log for that person.

<details>
<summary>Read-only connector read, the pre-state (HUMAN-RUN)</summary>

```bash
# HUMAN-RUN read-only. The user record, status and login only. Write its status in the ticket: every verify-status read-back below is judged against it
node scripts/adapters/okta-client.js user --user [OKTA_USER_ID] --execute
```
</details>

**Verification checkpoint:** [ ] status recorded (GUI and connector agree) · [ ] app list recorded · [ ] Google deactivation options recorded · [ ] admin-role check recorded.

## Phase B: Reset the password (R2)

**Purpose:** give the user a way back in: an emailed reset link (valid one hour) or a temporary password.

**If the reset email never arrives (R0 checks first):**

- Okta Admin Console → Directory → People → `[UPN]` → read the **primary** and **secondary email** on the profile: Okta sends the link to both, and a wrong or missing address is the usual cause.
- Read **Status**: **Pending user action** or **Staged** accounts have no password to reset: they need activation (Phase G), not a reset; **Password reset** means a reset is already pending and the user cannot sign in until they finish it.
- Okta Admin Console → Reports → System Log → search for `[UPN]` → read whether the reset event was recorded at all.
- Fallback: pick **Create a temporary password** in the gate below and hand `[TEMP_PASSWORD]` over out of band, or use the Okta API reset with `sendEmail=false`, which returns the reset link for you to deliver out of band.

**Before the click:** take as `[NOT_BEFORE]` the `approved_at` that `change-record.js approve` prints for this gate's change, and write it in the ticket. The read-back counts only events at or after it, so a time written after the click misses the reset and an older time can match an earlier one.
**One case only: a takeover worked from `/identity-compromise` Phase B.** There the new password goes to nobody and stays in the password manager, security has been told and the ticket says so, and the identity check comes before the hand-over, not before the reset. Every other reset, however urgent, waits for the identity check.
> **PREVIEW ONLY [okta-user-lifecycle-unlock-preview]:** Planning only; this runbook does not authorize it. When Phase A reads the status as **Locked out** and the user still knows the password, Okta's unlock is the lighter step: Directory, People, the **Locked Out** view, the user, **More Actions**, **Unlock Account** (Okta help, "Unlock an individual user account"). An unlock needs its own reviewed gate; the reset below is the last resort.

<!-- SAFETY GATE [okta-user-lifecycle-reset-password-portal] -->
- **Target:** [UPN]
- **Effect:** reset one user's Okta password; the current password stops working immediately and the user sets a new one from the emailed link or the temporary password
- **Scope:** one user; for an AD-sourced user under delegated authentication the original AD password does not expire, so the user can still sign in with it until AD is changed
- **Reversibility:** R2: forward-only; the old password cannot be restored and there is no undo as such; a new reset replaces it and the user sets the password they will use
- **Required confirmation:** Type exactly `RESET OKTA PASSWORD FOR [UPN]`.
- **Failure behavior:** Empty, declined, `yes`, or any other response means stop; no change is made.
- **Read-back:** `okta-client.js verify-password-reset --user [OKTA_USER_ID] --not-before [NOT_BEFORE] --change [CHANGE_ID] --execute`
**PORTAL ACTION [okta-user-lifecycle-reset-password-portal]:** Only after identity is verified out of band and the exact match:
1. Okta Admin Console → Directory → People → `[UPN]` → **Reset or Remove password**.
2. Pick **Send a password reset email** (the link goes to the primary and secondary email and expires in one hour) or **Create a temporary password** (the account is marked expired and the user must change it at sign-in); tick **Sign out user** to end their sessions on every device and browser; click **Reset password**.
3. Read back: the status reads **Password reset** until the user completes the flow, then **Active**.

```bash
# HUMAN-RUN read-only read-back, passes only when the System Log holds a user.account.reset_password event with outcome SUCCESS for the user at or after [NOT_BEFORE]
node scripts/adapters/okta-client.js verify-password-reset --user [OKTA_USER_ID] --not-before [NOT_BEFORE] --change [CHANGE_ID] --execute
```

If it fails, read Reports → System Log for `[UPN]` before anything else and never reset again to make it pass. Whether **Create a temporary password** writes the same event type is **[unconfirmed: check in the Okta Admin Console]**.

**Gotcha:** an admin-initiated reset lets the user in with the link or temporary password without other factors; deliver a temporary password out of band, never in the channel the request came from.

## Phase C: Clear user sessions

**Purpose:** sign the user out everywhere (lost device, leave of absence).

**Before the click:** write the current UTC time in the ticket as `[NOT_BEFORE]` (same rule as Phase B: a later time misses the clear, an older one can match an earlier clear).

<!-- SAFETY GATE [okta-user-lifecycle-clear-sessions-portal] -->
- **Target:** [UPN]
- **Effect:** clear every active Okta session for one user; with the dialog option ticked, Okta also revokes tokens for logout-enabled apps and Okta API tokens
- **Scope:** Okta identity-provider sessions (and optionally those tokens); sessions already created inside web or native apps are not cleared
- **Reversibility:** R1: not reversible and none needed; the user authenticates again on the next request
- **Required confirmation:** Type exactly `CLEAR OKTA SESSIONS FOR [UPN]`.
- **Failure behavior:** Empty, declined, `yes`, or any other response means stop; no change is made.
- **Read-back:** none (R1: no change record)
**PORTAL ACTION [okta-user-lifecycle-clear-sessions-portal]:** Only after the exact match:
1. Okta Admin Console → Directory → People → `[UPN]` → **More Actions** → **Clear User Sessions**.
2. In the **Clear sessions and revoke tokens** dialog, tick **Also include logout enabled apps and Okta API tokens** when the tokens must go too, then click **Clear and revoke**.
3. Read back: Reports → System Log shows the session-end events for `[UPN]`.

```bash
# HUMAN-RUN read-only read-back, passes only when the System Log holds a user.session.clear event with outcome SUCCESS for the user at or after [NOT_BEFORE]
node scripts/adapters/okta-client.js verify-sessions-cleared --user [OKTA_USER_ID] --not-before [NOT_BEFORE] --execute
```

**Gotcha:** suspending or deactivating a user already signs them out of all devices; a separate session clear is only needed while the user stays Active.

## Phase D: Suspend (R2, reversible containment)

**Purpose:** stop sign-in without touching assignments: leave of absence, contractor pause, or an HR review.

<!-- SAFETY GATE [okta-user-lifecycle-suspend-portal] -->
- **Target:** [UPN]
- **Effect:** suspend one Okta user; sign-in stops and every active Okta session ends
- **Scope:** one user; app and group assignments are kept and reinstated on unsuspend; the profile can still be updated
- **Reversibility:** R2: sign-in stops and every active Okta session ends, and the ended sessions do not come back; undo is the Phase E unsuspend gate under its own phrase
- **Required confirmation:** Type exactly `SUSPEND OKTA USER [UPN]`.
- **Failure behavior:** Empty, declined, `yes`, or any other response means stop; no change is made.
- **Read-back:** `okta-client.js verify-status --user [OKTA_USER_ID] --status SUSPENDED --change [CHANGE_ID] --execute`
**PORTAL ACTION [okta-user-lifecycle-suspend-portal]:** Only after the exact match:
1. Okta Admin Console → Directory → People → `[UPN]` → **More Actions** → **Suspend**.
2. Confirm in the dialog, then read the status back as **Suspended**.

```bash
# HUMAN-RUN read-only read-back, passes only when the user record reads status SUSPENDED. It proves the suspend only when Phase A recorded ACTIVE
node scripts/adapters/okta-client.js verify-status --user [OKTA_USER_ID] --status SUSPENDED --change [CHANGE_ID] --execute
```

**Verification checkpoint:** [ ] status reads Suspended · [ ] `verify-status --status SUSPENDED` passed against a recorded pre-state of ACTIVE · [ ] the Applications tab still lists the apps.

## Phase E: Unsuspend

**Purpose:** bring a suspended user back with every membership intact.

<!-- SAFETY GATE [okta-user-lifecycle-unsuspend-portal] -->
- **Target:** [UPN]
- **Effect:** unsuspend one Okta user; app and group memberships are reinstated
- **Scope:** one suspended user
- **Reversibility:** R2: access returns at once to every reinstated app and group membership; undo is to suspend again under the Phase D phrase
- **Required confirmation:** Type exactly `REACTIVATE SUSPENDED OKTA USER [UPN]`.
- **Failure behavior:** Empty, declined, `yes`, or any other response means stop; no change is made.
- **Read-back:** `okta-client.js verify-status --user [OKTA_USER_ID] --status ACTIVE --change [CHANGE_ID] --execute`
**PORTAL ACTION [okta-user-lifecycle-unsuspend-portal]:** Only after the exact match:
1. Okta Admin Console → Directory → People → **Suspended** (left menu) → `[UPN]` → **Activate**.
2. Read the status back as **Active**.

```bash
# HUMAN-RUN read-only read-back, passes only when the user record reads status ACTIVE. It proves the unsuspend only when the connector user read showed SUSPENDED just before the click
node scripts/adapters/okta-client.js verify-status --user [OKTA_USER_ID] --status ACTIVE --change [CHANGE_ID] --execute
```

## Phase F: Deactivate (R3)

**Purpose:** the leaver action: cut the user off at the identity provider so every federated and provisioned app stops trusting them.

**Try first:** Phase D, Suspend, when the user may come back or the ticket is containment only: it keeps app and group assignments and Phase E undoes it. Deactivate is for the leaver.

<!-- SAFETY GATE [okta-user-lifecycle-deactivate-portal] -->
- **Target:** [UPN] in Okta
- **Effect:** deactivate the Okta user; Okta deprovisions every assigned app that has deprovisioning enabled
- **Scope:** one Okta user and its app assignments; admin roles are revoked; group memberships and enrolled authenticators are kept; inactive, private, system and deprecated apps are not deprovisioned
- **Reversibility:** R3: Okta Activate brings the account back, but app assignments may have to be re-assigned and the Okta password is permanently deleted; data an app destroys on deprovisioning (email, files) is not recovered by Okta
- **Required confirmation:** Type exactly `DEACTIVATE OKTA USER [UPN]`.
- **Failure behavior:** Empty, declined, `yes`, or any other response means stop; no change is made.
- **Read-back:** `okta-client.js verify-status --user [OKTA_USER_ID] --status DEPROVISIONED --change [CHANGE_ID] --execute`
**PORTAL ACTION [okta-user-lifecycle-deactivate-portal]:** Only after the Phase A read-backs, the independent review for a multi-system offboarding, and the exact match:
1. Okta Admin Console → Directory → People → `[UPN]` → **More Actions** → **Deactivate**.
2. Confirm in the **Deactivate Person** dialog, then read the status back as **Deactivated** (deactivation runs as a background task; admins receive an email listing users deactivated in the past 30 minutes).

**WAIT UNTIL** the read-back below passes. Deactivation runs in the background, so the status can still read the old value for a while: run the read again, never the deactivation.

```bash
# HUMAN-RUN read-only read-back of [okta-user-lifecycle-deactivate-portal] or [okta-user-lifecycle-deactivate], passes only when the user record reads status DEPROVISIONED, Deactivated in the Admin Console. It proves the change only when Phase A recorded another status
node scripts/adapters/okta-client.js verify-status --user [OKTA_USER_ID] --status DEPROVISIONED --change [CHANGE_ID] --execute
```

**WAIT UNTIL** the Google side shows the provisioning result: Admin console → Directory → Users → `[USER@DOMAIN.COM]` → status. With no deactivation options selected the account is **Suspended**; with *Do not suspend user* it stays **Active** and the Google suspension is a separate gated step in `/gws-offboard`.

**Verification checkpoint:** [ ] Okta status reads Deactivated · [ ] `verify-status --status DEPROVISIONED` passed · [ ] the Applications tab is empty · [ ] the Google status is recorded in the ticket.

## Phase G: Activate a deactivated (or staged) user

**Purpose:** a returning user, or an activation that never completed.

<!-- SAFETY GATE [okta-user-lifecycle-activate-portal] -->
- **Target:** [UPN]
- **Effect:** activate one deactivated Okta user; the user receives an activation email with setup instructions
- **Scope:** one user; apps removed at deactivation are not restored automatically; re-assign them directly or through group memberships and rules
- **Reversibility:** R1: one account; the access it grants is undone by suspending it under the Phase D phrase (deactivating again is the separate R3 Phase F gate); the user has no password until they complete the activation email, so the account sits at Pending user action until then
- **Required confirmation:** Type exactly `ACTIVATE OKTA USER [UPN]`.
- **Failure behavior:** Empty, declined, `yes`, or any other response means stop; no change is made.
- **Read-back:** none (R1: no change record)
**PORTAL ACTION [okta-user-lifecycle-activate-portal]:** Only after the exact match:
1. Okta Admin Console → Directory → People → filter the **Status** menu to **Deactivated** → `[UPN]` → **Activate** on the profile page.
2. Confirm in the **Activate Person** dialog, then read the status back as **Active** (or **Pending user action** until the user finishes the activation email).

Right after the click: if the Admin Console shows **Pending user action**, run the first read-back and wait for the user; if it already shows **Active**, go straight to the second. Both prove the change only when Phase A recorded DEPROVISIONED or STAGED.

```bash
# HUMAN-RUN read-only read-back, right after the click, passes when the status reads PROVISIONED, Pending user action in the Admin Console
node scripts/adapters/okta-client.js verify-status --user [OKTA_USER_ID] --status PROVISIONED --execute
```

**WAIT UNTIL** the user completes the activation email, then run the final read-back, check the Applications tab and re-assign what the role needs (`/okta-app-assignment`).

```bash
# HUMAN-RUN read-only read-back, after the user finishes the activation email, passes when the status reads ACTIVE
node scripts/adapters/okta-client.js verify-status --user [OKTA_USER_ID] --status ACTIVE --execute
```

## Phase H: Delete (R3, permanent, after deactivation and independent review)

**Purpose:** remove the record when retention allows. The user must already be Deactivated.

**Try first:** keep the user Deactivated (Phase F): nothing is purged, and Phase G can bring the account back.

<!-- SAFETY GATE [okta-user-lifecycle-delete-portal] -->
- **Target:** [UPN]
- **Effect:** delete one deactivated Okta user permanently; Okta purges the customer data within 30 days
- **Scope:** one deactivated user; factors, group memberships, linked objects and the Universal Directory record go with it; a technical or billing contact cannot be deleted
- **Reversibility:** R3: none; the deletion cannot be undone, and the username becomes reusable
- **Required confirmation:** Type exactly `DELETE OKTA USER [UPN]`.
- **Failure behavior:** Empty, declined, `yes`, or any other response means stop; no change is made.
- **Read-back:** none (no Okta verify-* command proves a deleted user, verify-status reads a live one: its proof is the read its step names)
**PORTAL ACTION [okta-user-lifecycle-delete-portal]:** Only after the status reads Deactivated, the retention decision and the independent out-of-session review are in the ticket, and the exact match:
1. Okta Admin Console → Directory → People → filter the **Status** menu to **Deactivated** → `[UPN]` → **Delete**.
2. Click **Delete** in the **Delete Person** dialog, then read back: `[UPN]` no longer appears on the People page.

No connector read-back covers a delete; the People page read-back above is the check.

<details>
<summary>Okta API, the scale version (HUMAN-RUN, for reference)</summary>

Export `OKTA_API_TOKEN` from the secret manager first (never paste a token into a ticket). Okta recommends OAuth 2.0 over SSWS tokens; an SSWS token inherits its creator's privileges and expires after 30 days unused. The lifecycle endpoints accept the user ID or the login in the path; `[USER_ID]` is used below. Whichever way a change is made, here or in the Admin Console, the connector read-back in its phase above is the proof.

```bash
# HUMAN-RUN, read-only: current status, app links and enrolled factors; nothing here changes anything
curl -sS "https://[@Aegion_OKTA_ORG_URL]/api/v1/users/[USER_ID]" -H "Authorization: SSWS ${OKTA_API_TOKEN}"   # status: ACTIVE, SUSPENDED, RECOVERY, DEPROVISIONED, …
curl -sS "https://[@Aegion_OKTA_ORG_URL]/api/v1/users/[USER_ID]/factors" -H "Authorization: SSWS ${OKTA_API_TOKEN}"   # enrolled factors (kept on deactivate, removed on delete)
```

```bash
# HUMAN-RUN, reset the password by API: the user sits in RECOVERY until they finish the reset flow
# SAFETY GATE [okta-user-lifecycle-reset-password]
# Target: [USER_ID]
# Effect: reset the user’s Okta password, the user cannot sign in until they complete the reset flow
# Scope: one user, sendEmail=true emails the one-time link, sendEmail=false returns the link in the response for out-of-band delivery
# Reversibility: R2: forward-only, the old password cannot be restored, a new reset replaces it. For an AD-sourced user the original AD password does not expire
# Required confirmation: type exactly "RESET OKTA PASSWORD FOR [USER_ID]"
# Failure behavior: Empty, declined, "yes", or any other response means stop, and no change is made.
# Read-back: okta-client.js verify-password-reset --user [OKTA_USER_ID] --not-before [NOT_BEFORE] --change [CHANGE_ID] --execute
# the exact phrase to type
required_confirmation="RESET OKTA PASSWORD FOR [USER_ID]"
# shows the phrase
printf '%s\n' "Type exactly: $required_confirmation"
# reads one line exactly as typed and runs the change only on an exact, case-sensitive match
if IFS= read -r confirmation && [ "$confirmation" = "$required_confirmation" ]; then
  # emails the one-time reset link, status becomes RECOVERY
  curl -sS -X POST "https://[@Aegion_OKTA_ORG_URL]/api/v1/users/[USER_ID]/lifecycle/reset_password?sendEmail=true" -H "Authorization: SSWS ${OKTA_API_TOKEN}"
else
  # explains the stop
  echo "Confirmation did not match. No change was made." >&2
  # stops with a failure status
  exit 1
fi
# read-back: status RECOVERY until the user finishes, then ACTIVE
curl -sS "https://[@Aegion_OKTA_ORG_URL]/api/v1/users/[USER_ID]" -H "Authorization: SSWS ${OKTA_API_TOKEN}"
```

```bash
# HUMAN-RUN, clear the user’s Okta sessions
# SAFETY GATE [okta-user-lifecycle-clear-sessions]
# Target: [USER_ID]
# Effect: clear every active Okta identity-provider session for the user, sessions inside web or native apps are not cleared
# Scope: one user’s Okta sessions
# Reversibility: R1: not reversible and none needed, the user authenticates again
# Required confirmation: type exactly "CLEAR OKTA SESSIONS FOR [USER_ID]"
# Failure behavior: Empty, declined, "yes", or any other response means stop, and no change is made.
# Read-back: none, R1: no change record
# the exact phrase to type
required_confirmation="CLEAR OKTA SESSIONS FOR [USER_ID]"
# shows the phrase
printf '%s\n' "Type exactly: $required_confirmation"
# reads one line exactly as typed and runs the change only on an exact, case-sensitive match
if IFS= read -r confirmation && [ "$confirmation" = "$required_confirmation" ]; then
  # revokes all active identity-provider sessions
  curl -sS -X DELETE "https://[@Aegion_OKTA_ORG_URL]/api/v1/users/[USER_ID]/sessions" -H "Authorization: SSWS ${OKTA_API_TOKEN}"
else
  # explains the stop
  echo "Confirmation did not match. No change was made." >&2
  # stops with a failure status
  exit 1
fi
# read-back: the user is still ACTIVE, the System Log shows the session end
curl -sS "https://[@Aegion_OKTA_ORG_URL]/api/v1/users/[USER_ID]" -H "Authorization: SSWS ${OKTA_API_TOKEN}"
```

```bash
# HUMAN-RUN, suspend: only an ACTIVE user can be suspended
# SAFETY GATE [okta-user-lifecycle-suspend]
# Target: [USER_ID]
# Effect: suspend one Okta user, group and app assignments are retained
# Scope: one ACTIVE user
# Reversibility: R2: sign-in stops and the ended sessions do not come back, undo with the separate unsuspend gate below under its own phrase
# Required confirmation: type exactly "SUSPEND OKTA USER [USER_ID]"
# Failure behavior: Empty, declined, "yes", or any other response means stop, and no change is made.
# Read-back: okta-client.js verify-status --user [OKTA_USER_ID] --status SUSPENDED --change [CHANGE_ID] --execute
# the exact phrase to type
required_confirmation="SUSPEND OKTA USER [USER_ID]"
# shows the phrase
printf '%s\n' "Type exactly: $required_confirmation"
# reads one line exactly as typed and runs the change only on an exact, case-sensitive match
if IFS= read -r confirmation && [ "$confirmation" = "$required_confirmation" ]; then
  # suspends the user
  curl -sS -X POST "https://[@Aegion_OKTA_ORG_URL]/api/v1/users/[USER_ID]/lifecycle/suspend" -H "Authorization: SSWS ${OKTA_API_TOKEN}"
else
  # explains the stop
  echo "Confirmation did not match. No change was made." >&2
  # stops with a failure status
  exit 1
fi
# read-back: status SUSPENDED
curl -sS "https://[@Aegion_OKTA_ORG_URL]/api/v1/users/[USER_ID]" -H "Authorization: SSWS ${OKTA_API_TOKEN}"
```

```bash
# HUMAN-RUN, unsuspend: only a SUSPENDED user
# SAFETY GATE [okta-user-lifecycle-unsuspend]
# Target: [USER_ID]
# Effect: unsuspend one Okta user, the user returns to ACTIVE with memberships intact
# Scope: one SUSPENDED user
# Reversibility: R2: access returns at once to every reinstated app and group membership, suspend again under the suspend phrase
# Required confirmation: type exactly "UNSUSPEND OKTA USER [USER_ID]"
# Failure behavior: Empty, declined, "yes", or any other response means stop, and no change is made.
# Read-back: okta-client.js verify-status --user [OKTA_USER_ID] --status ACTIVE --change [CHANGE_ID] --execute
# the exact phrase to type
required_confirmation="UNSUSPEND OKTA USER [USER_ID]"
# shows the phrase
printf '%s\n' "Type exactly: $required_confirmation"
# reads one line exactly as typed and runs the change only on an exact, case-sensitive match
if IFS= read -r confirmation && [ "$confirmation" = "$required_confirmation" ]; then
  # returns the user to ACTIVE
  curl -sS -X POST "https://[@Aegion_OKTA_ORG_URL]/api/v1/users/[USER_ID]/lifecycle/unsuspend" -H "Authorization: SSWS ${OKTA_API_TOKEN}"
else
  # explains the stop
  echo "Confirmation did not match. No change was made." >&2
  # stops with a failure status
  exit 1
fi
# read-back: status ACTIVE
curl -sS "https://[@Aegion_OKTA_ORG_URL]/api/v1/users/[USER_ID]" -H "Authorization: SSWS ${OKTA_API_TOKEN}"
```

```bash
# HUMAN-RUN, deactivate: destructive, the API warns it cannot be recovered
# SAFETY GATE [okta-user-lifecycle-deactivate]
# Target: [USER_ID] in Okta
# Effect: deactivate the Okta user, Okta deprovisions every assigned app that has deprovisioning enabled
# Scope: one Okta user and its app assignments. Groups and factors are kept
# Reversibility: R3: activation may need app assignments re-created, the Okta password is permanently deleted, app data destroyed by deprovisioning is not recovered
# Required confirmation: type exactly "DEACTIVATE OKTA USER [USER_ID]"
# Failure behavior: Empty, declined, "yes", or any other response means stop, and no change is made.
# Read-back: okta-client.js verify-status --user [OKTA_USER_ID] --status DEPROVISIONED --change [CHANGE_ID] --execute
# the exact phrase to type
required_confirmation="DEACTIVATE OKTA USER [USER_ID]"
# shows the phrase
printf '%s\n' "Type exactly: $required_confirmation"
# reads one line exactly as typed and runs the change only on an exact, case-sensitive match
if IFS= read -r confirmation && [ "$confirmation" = "$required_confirmation" ]; then
  # deactivates the user, transitioningToStatus DEPROVISIONED while it runs
  curl -sS -X POST "https://[@Aegion_OKTA_ORG_URL]/api/v1/users/[USER_ID]/lifecycle/deactivate" -H "Authorization: SSWS ${OKTA_API_TOKEN}"
else
  # explains the stop
  echo "Confirmation did not match. No change was made." >&2
  # stops with a failure status
  exit 1
fi
# read-back: status DEPROVISIONED
curl -sS "https://[@Aegion_OKTA_ORG_URL]/api/v1/users/[USER_ID]" -H "Authorization: SSWS ${OKTA_API_TOKEN}"
```

```bash
# HUMAN-RUN, activate a STAGED or DEPROVISIONED user: reactivate is a different call for PROVISIONED or RECOVERY users
# SAFETY GATE [okta-user-lifecycle-activate]
# Target: [USER_ID]
# Effect: activate one STAGED or DEPROVISIONED Okta user, Okta emails the activation link
# Scope: one user, apps removed at deactivation are not restored by this call
# Reversibility: R1: suspend under the suspend phrase undoes the access. Deactivating again is the separate R3 gate. The user has no password until they complete the activation link
# Required confirmation: type exactly "ACTIVATE OKTA USER [USER_ID]"
# Failure behavior: Empty, declined, "yes", or any other response means stop, and no change is made.
# Read-back: none, R1: no change record
# the exact phrase to type
required_confirmation="ACTIVATE OKTA USER [USER_ID]"
# shows the phrase
printf '%s\n' "Type exactly: $required_confirmation"
# reads one line exactly as typed and runs the change only on an exact, case-sensitive match
if IFS= read -r confirmation && [ "$confirmation" = "$required_confirmation" ]; then
  # starts activation and emails the link
  curl -sS -X POST "https://[@Aegion_OKTA_ORG_URL]/api/v1/users/[USER_ID]/lifecycle/activate?sendEmail=true" -H "Authorization: SSWS ${OKTA_API_TOKEN}"
else
  # explains the stop
  echo "Confirmation did not match. No change was made." >&2
  # stops with a failure status
  exit 1
fi
# read-back: transitioningToStatus ACTIVE, then ACTIVE. PROVISIONED until the link is used when no password exists
curl -sS "https://[@Aegion_OKTA_ORG_URL]/api/v1/users/[USER_ID]" -H "Authorization: SSWS ${OKTA_API_TOKEN}"
```

```bash
# HUMAN-RUN, delete: permanent, only a DEPROVISIONED user. On a user not yet deactivated the first call deactivates and a second call deletes
# SAFETY GATE [okta-user-lifecycle-delete]
# Target: [USER_ID]
# Effect: delete one DEPROVISIONED Okta user permanently, on a user who is not yet deactivated this call deactivates instead and a second call deletes
# Scope: one deactivated user and its factors, group memberships, linked objects and directory record
# Reversibility: R3: none, the deletion cannot be undone
# Required confirmation: type exactly "DELETE OKTA USER [USER_ID]"
# Failure behavior: Empty, declined, "yes", or any other response means stop, and no change is made.
# Read-back: none, no Okta verify-* command proves a deleted user, verify-status reads a live one: its proof is the read its step names
# the exact phrase to type
required_confirmation="DELETE OKTA USER [USER_ID]"
# shows the phrase
printf '%s\n' "Type exactly: $required_confirmation"
# reads one line exactly as typed and runs the change only on an exact, case-sensitive match
if IFS= read -r confirmation && [ "$confirmation" = "$required_confirmation" ]; then
  # deletes the deactivated user
  curl -sS -X DELETE "https://[@Aegion_OKTA_ORG_URL]/api/v1/users/[USER_ID]" -H "Authorization: SSWS ${OKTA_API_TOKEN}"
else
  # explains the stop
  echo "Confirmation did not match. No change was made." >&2
  # stops with a failure status
  exit 1
fi
# read-back: 404 means the user is no longer returned
curl -sS "https://[@Aegion_OKTA_ORG_URL]/api/v1/users/[USER_ID]" -H "Authorization: SSWS ${OKTA_API_TOKEN}"
```
</details>

## ⚠️ Risk warning

- **Deactivate is destructive beyond Okta:** apps with deprovisioning enabled are deprovisioned, which can destroy app data such as email or files; with the Google integration at its defaults the Google account is suspended. Read the integration's deactivation options before the phrase, and run the Google data transfer in `/gws-offboard` before any Google deletion.
- **Delete has no undo and needs a deactivated user first.** The API's first DELETE on an active user deactivates; a second DELETE deletes. Customer data is purged within 30 days.
- **A Google super admin bypasses Okta SSO:** deactivating in Okta does not stop a super admin from signing in to the Google Admin console directly.
- **Password reset on an AD-sourced user does not expire the AD password:** the old password still works until AD is changed. An admin-initiated reset also lets the user in without other factors, so deliver temporary passwords out of band.
- **Clear User Sessions does not reach sessions already created inside web or native apps**; for a true sign-out everywhere combine it with the apps' own logout where Universal Logout is not configured.

## ✅ Verification checklist

- [ ] Okta Admin Console → Directory → People → `[UPN]` shows the intended status (Active / Password reset / Suspended / Deactivated, or absent after delete); API read-back `GET /api/v1/users/[USER_ID]` agrees (`ACTIVE`, `RECOVERY`, `SUSPENDED`, `DEPROVISIONED`, or 404).
- [ ] Okta Admin Console → Reports → System Log shows the lifecycle event for `[UPN]` with the expected admin and time.
- [ ] The connector read-back for the change passed (exit 0, `"verified": true`) against the pre-state recorded before it: `verify-status --status SUSPENDED` after a suspend, `--status ACTIVE` after an unsuspend, `--status DEPROVISIONED` after a deactivate, `--status PROVISIONED` then `--status ACTIVE` after an activate.
- [ ] After a password reset: `verify-password-reset --not-before [NOT_BEFORE]` passed, with `[NOT_BEFORE]` written before the click.
- [ ] After a session clear: `verify-sessions-cleared --not-before [NOT_BEFORE]` passed, with `[NOT_BEFORE]` written before the click.
- [ ] After a password reset: the user signed in with the new password and the status is back to Active.
- [ ] After a session clear, suspend or deactivate: the user reports being signed out on every device.
- [ ] After a deactivation: the Applications tab is empty, and the Google account shows the expected provisioning result (`gam info user "[USER@DOMAIN.COM]"` or Admin console → Directory → Users → status), recorded in the ticket.
- [ ] After a delete: `[UPN]` is absent from the People page and the ticket notes the 30-day customer-data purge.
- [ ] For a leaver: the ticket says where the mail goes and until what date (decided in `/gws-offboard`), how long the account stays Deactivated before any deletion, and that an Okta deletion has no restore window.
- [ ] For a "cannot reach Okta" ticket: the scope (who, which site, which services) and the status.okta.com reading are in the ticket, and the network and name-resolution path was checked before any account change.

## 📝 Jira-ready note

Use the completed form only when every read-back above passed; otherwise write a partial-state note naming what is verified, what is pending, and the next owner.

> [Only if all checks passed] Okta lifecycle change for `[UPN]`: [password reset by email link / temporary password handed over out of band · sessions cleared · suspended · unsuspended · deactivated · activated · deleted] at [timestamp], confirmed by the exact phrase. Status read back as [status] (API [status]); connector read-back [verify-status / verify-password-reset / verify-sessions-cleared] passed at [timestamp] against the recorded pre-state [status]. [Deactivation: Google account [suspended by Okta provisioning / left active per "Do not suspend user"; Google suspension tracked in `[JIRA-###]`]; app assignments removed; independent review recorded.] [Deletion: user absent from People; 30-day purge noted; no restore window.] [Leaver: mail decided in `[JIRA-###]`; the account stays Deactivated until [date].] System Log shows the event. Time spent: [X] min.

## Aha moment

Suspend, deactivate and delete are three different promises: suspend keeps everything, deactivate cuts the apps and the password, delete erases the record. Pick the weakest one that meets the ticket, because the stronger ones cannot be walked back.

## Career upgrade

Mapping lifecycle states to downstream provisioning effects is the core of IAM engineering: the same model drives SCIM, HR-driven provisioning and joiner/mover/leaver automation.

## Next action

Run Phase A and record the status, the app list and the Google integration's deactivation options before choosing a phase.

**Sources (checked 2026-10-15):** help.okta.com/oie/en-us/content/topics/users-groups-profiles/usgp-end-user-states.htm · help.okta.com/oie/en-us/content/topics/users-groups-profiles/usgp-suspend.htm · help.okta.com/oie/en-us/content/topics/users-groups-profiles/usgp-deactivate-user-account.htm · help.okta.com/oie/en-us/content/topics/users-groups-profiles/usgp-activate-user-account.htm · help.okta.com/oie/en-us/content/topics/users-groups-profiles/usgp-reset-individual.htm · help.okta.com/oie/en-us/content/topics/oda/device-logout.htm · help.okta.com/oie/en-us/content/topics/provisioning/google/managing-g-suite-users.htm · help.okta.com/en-us/content/topics/provisioning/google/google-provisioning.htm · developer.okta.com/docs/api/openapi/okta-management/management/tags/userlifecycle.md · developer.okta.com/docs/api/openapi/okta-management/management/tags/userlifecycle/other/activateuser.md · developer.okta.com/docs/api/openapi/okta-management/management/tags/user.md · developer.okta.com/docs/api/openapi/okta-management/management/tags/usercred.md · developer.okta.com/docs/api/openapi/okta-management/management/tags/usercred/other/resetpassword.md · developer.okta.com/docs/api/openapi/okta-management/management/tags/usersessions.md · developer.okta.com/docs/guides/create-an-api-token/main/

**Sources (checked 2026-11-13, vendor facts in `docs/aegis/batch11/vendor-facts-google-okta-jamf.md`):** help.okta.com/oie/en-us/content/topics/users-groups-profiles/usgp-deactivate-user-account.htm (a deletion cannot be undone; customer data deleted in 30 days; reactivation may need apps assigned again) · status.okta.com (Okta's status page).
