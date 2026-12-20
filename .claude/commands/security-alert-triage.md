---
description: Triage a security alert (Defender / Entra Identity Protection / suspicious sign-in or email) — assess → contain → investigate → remediate → document. Portal first. Placeholders only.
disable-model-invocation: true
---

# /security-alert-triage

> **Execution boundary:** Read-only diagnostics remain available. Every state-changing line below is a non-executing preview unless an immediately adjacent `SAFETY GATE` names the target, effect, scope, reversibility, and exact confirmation. Unmarked mutations must move to a separate reviewed runbook before execution; do not click, paste, or run them from this command.

**Change record (R2 and R3 gates):** before a gate whose reversibility is R2 or R3 and that has a read-back named for it below (the session revocation and the cloud sign-in blocks), open its change record with `node scripts/audit/change-record.js open` (this runbook as `--command`, the gate's id as `--gate`, and that read-back as `--read-back`), then record the ticket's approval with `approve`. The id it prints is `[CHANGE_ID]`. That gate's read-back passes `--change [CHANGE_ID]`: it refuses to read until the change is open for that read-back and approved, and only a read-back run that way can be linked to the change with `change-record.js link` (`scripts/audit/README.md`). Name the read-back with the flags on its line below that change what its pass means, such as `msgraph:verify-account-enabled --enabled false`, and run the line with the same flags: a read with other flags is refused under the change and never counts for it. The on-premises AD disable has no read-back in a read-only connector, so it takes no change record (`open` refuses it): its proof is the AD read its procedure names. A read-back whose line has `--not-before` is named with it and no value, such as `msgraph:verify-sessions-revoked --not-before`, and is run with `--not-before` at or after the approval's time, which `approve` prints: a read bounded earlier never proves the change (batch G4).

**Verdict:** Work it as an incident: **assess severity → contain the account/device → investigate scope → remediate → document.** For a likely account compromise, containment comes before deep investigation, in this order: close the way in (reset the password, or block sign-in), then revoke sessions straight after. Stop the bleeding first.

## What to check first
- **Source:** Defender (defender.microsoft.com → Incidents & alerts), entra.microsoft.com → ID Protection → **Risky users / Risky sign-ins**, or a quarantine/phish report.
- **Severity + scope:** one user or many? Any successful risky sign-in / inbox rule / mass send?
- **Who owns it** (answer-format section 2, rule a; the Incident answer of section 9): the tech does not work a suspected compromise alone. Name the escalation at the start, to the security lead, the security on-call or the incident response team, and hand them what was seen, when it was first seen, which account or device, and the evidence (the alert, the sign-in log entries, the message with its headers, the rules found). Containment below follows their call, and nobody calls the alert harmless before they have looked.

## Step-by-step (portal first)

**1. Assess** — open the alert: who, what, when, from where (IP/country/device), success or blocked.

The severity written at this step is the alert's own, and it is provisional. How serious the incident is gets said only after the audit-log read in step 3 (answer-format section 2, "Who else, and what left"): not in the first note, and not in the message to the user.

**2. Contain (if account likely compromised):** reset the password or block the sign-in first, then end the sessions. Sessions ended first let whoever holds the password sign straight back in (`knowledge/security/decision-trees.md`, tree 4).
- **Close the way in:** reset the password to one nobody holds yet, under `password-reset-cloud-portal` or, for a synchronized identity, `password-reset-synced-portal` in `/password-reset`; it is handed over later, on a verified channel. Or block the sign-in, when the role that owns the incident decides so.
> **PREVIEW ONLY [security-account-block-portal]:** First resolve `OnPremisesSyncEnabled` and the source-of-authority identity. A synchronized identity requires the authoritative AD disable and a separately confirmed cloud gap block; a cloud-only identity uses the cloud-only gate below. This portal checklist cannot block either identity type.

> **PREVIEW ONLY [security-account-block-followup-portal]:** Source-authoritative sign-in containment is a separate effect. Resolve `OnPremisesSyncEnabled` and route `[UPN]` to `/security-alert-triage`; this checklist cannot block either the synchronized or cloud-only path.
- Prepare source-authoritative sign-in containment in the separately reviewed command above.
- **Then end the sessions, straight after:** a reset alone leaves some cookies and, from most consoles, app tokens alive (vendor facts SV-82 and SV-83). Treat the separately gated session-revocation action below as independent; a block approval never authorizes revocation, and a revocation approval never authorizes a block.

<!-- SAFETY GATE [security-session-revoke-portal] -->
- **Target:** [UPN]
- **Effect:** invalidate Microsoft Entra refresh tokens and browser session cookies
- **Scope:** Entra-managed refresh tokens and browser cookies for one user; current access tokens and app-issued sessions can persist until expiry
- **Reversibility:** R2 (CLAUDE.md, Risk-Classified Execution Policy: a revocation fits no row cleanly, one object but no undo command, so it takes the higher of the two rows it touches, the multi-object or hard-to-reverse row): not reversible; the user must authenticate again
- **Required confirmation:** Type exactly `REVOKE ENTRA SESSIONS FOR [UPN]`.
- **Failure behavior:** Empty, declined, `yes`, or any other response means stop; no change is made.
- **Read-back:** `msgraph-client.js verify-sessions-revoked --user [USER_ID] --not-before [NOT_BEFORE] --change [CHANGE_ID] --execute`
**PORTAL ACTION [security-session-revoke-portal]:** Only the separate exact match authorizes Entra → Users → `[UPN]` → **Overview** → **Revoke sessions**. Verify after propagation.

> **PREVIEW ONLY [security-credential-remediation]:** Password reset and MFA method changes require their own exact gates in `/password-reset` and `/mfa-issue`; containment approval does not authorize them.
- Check for attacker persistence: Outlook **inbox rules** (auto-forward/delete), **mail forwarding** (EAC), new **app passwords** / OAuth consents.
- Proposed follow-up, once those are gone: re-register MFA through `/mfa-issue`, and hand over the new password on a verified channel.

**3. Investigate scope:**
- Entra → **Sign-in logs** for `[UPN]` (other successful risky logins?).
- Defender → **Explorer / Threat hunting** for the phish — who else received it? clicked?
- Message trace (EAC) for spread.
- **Who else, and what left** (answer-format section 2; a read, R0, no gate): once step 2 has closed the path, the next step is the audit log. A person with the Audit Logs or View-Only Audit Logs role searches it in the Microsoft Purview portal for `[UPN]`, over the whole time the account was in other hands (without an E5 licence it goes back 180 days). What left: Accessed mailbox items and Sent message using Send As permissions for mail; Accessed file, Downloaded file and the sharing activities (a new sharing invitation, an anonymous link) for SharePoint and OneDrive. Who else: the same source address, app or inbox rule on other accounts, in the sign-in logs above and in the same audit search without the user filter. Vendor facts: `docs/aegis/batch11/vendor-facts-microsoft.md` MB-20 to MB-23.

**4. Remediate:**
> **PREVIEW ONLY [security-message-policy-remediation]:** Purge, sender blocking, and Conditional Access changes are separate effects requiring separate reviewed commands and gates.
- Purge the phish (`/email-quarantine` / Defender → soft/hard delete), block sender/domain.
- Confirm no forwarding/rules remain; tighten CA if a gap was used.

**5. Document** — incident report (`/incident-report`): timeline, scope, actions, root cause.

<details>
<summary>PowerShell — block one verified cloud-only account</summary>

```powershell
Connect-MgGraph -Scopes "User.ReadWrite.All"
$upn = "[UPN]"
$user = Get-MgUser -UserId $upn -Property Id,UserPrincipalName,AccountEnabled,OnPremisesSyncEnabled -ErrorAction Stop
Write-Host "Resolved user: $($user.UserPrincipalName); ID: $($user.Id); AccountEnabled: $($user.AccountEnabled); Synced: $($user.OnPremisesSyncEnabled)"
if ($user.OnPremisesSyncEnabled -eq $true) { throw "This identity is synchronized. Stop and use the authoritative AD containment path below." }
if (-not $user.AccountEnabled) { throw "The account is already blocked. No change was made." }
# SAFETY GATE [security-account-block]
# Target: the resolved cloud-only user ID and UPN in $user
# Effect: blocks Microsoft Entra sign-in for that cloud-only account
# Scope: one verified cloud-only user account
# Reversibility: R3 (CLAUDE.md, Risk-Classified Execution Policy, the R3 row, "disable"): reversible by a separate reviewed re-enable action
# Read-back: msgraph-client.js verify-account-enabled --user [USER_ID] --enabled false --change [CHANGE_ID] --execute
$requiredConfirmation = "BLOCK CLOUD-ONLY SIGN-IN FOR $($user.UserPrincipalName) ID $($user.Id)"
$confirmation = Read-Host "Type '$requiredConfirmation' to confirm"
if ($confirmation -ceq $requiredConfirmation) {
    Update-MgUser -UserId $user.Id -AccountEnabled:$false -ErrorAction Stop
    $verified = Get-MgUser -UserId $user.Id -Property AccountEnabled -ErrorAction Stop
    if ($verified.AccountEnabled) { throw "Block request returned but read-back still shows enabled. Stop and investigate partial state." }
} else {
    throw "Confirmation did not match. Sign-in was not blocked."
}
```
</details>

<details>
<summary>PowerShell — contain one verified synchronized identity</summary>

```powershell
Connect-MgGraph -Scopes "User.ReadWrite.All"
$upn = "[UPN]"
$cloudUser = Get-MgUser -UserId $upn -Property Id,UserPrincipalName,AccountEnabled,OnPremisesSyncEnabled -ErrorAction Stop
if ($cloudUser.OnPremisesSyncEnabled -ne $true) { throw "The resolved identity is not synchronized. Stop and use the cloud-only path." }
$authoritativeUpn = [string]$cloudUser.UserPrincipalName
$adUsers = @(Get-ADUser -Filter { UserPrincipalName -eq $authoritativeUpn } -Properties Enabled,ObjectGuid,UserPrincipalName -ErrorAction Stop)
if ($adUsers.Count -ne 1) { throw "Expected exactly one authoritative AD identity for $upn; found $($adUsers.Count). No change was made." }
$adUser = $adUsers[0]
if ($adUser.UserPrincipalName -cne $cloudUser.UserPrincipalName) { throw "AD and Entra UPNs do not match exactly. No change was made." }
if (-not $adUser.Enabled) { throw "The authoritative AD account is already disabled. No change was made." }

# SAFETY GATE [security-synced-ad-disable]
# Target: the resolved authoritative AD account UPN and ObjectGuid
# Effect: disables the synchronized identity at its on-premises source of authority
# Scope: one exact AD identity; no cloud write is authorized by this phrase
# Reversibility: R3 (CLAUDE.md, Risk-Classified Execution Policy, the R3 row, "disable"): reversible through a separately reviewed Enable-ADAccount action
# Read-back: none, on-premises Active Directory: no connector reads it, and Graph verify-account-enabled --enabled false also passes after the separate cloud-gap block, so it cannot prove this change
$requiredConfirmation = "DISABLE AUTHORITATIVE AD USER $($adUser.UserPrincipalName) GUID $($adUser.ObjectGuid)"
$confirmation = Read-Host "Type '$requiredConfirmation' to confirm"
if ($confirmation -ceq $requiredConfirmation) {
    Disable-ADAccount -Identity $adUser.ObjectGuid -ErrorAction Stop
    $verifiedAdUser = Get-ADUser -Identity $adUser.ObjectGuid -Properties Enabled -ErrorAction Stop
    if ($verifiedAdUser.Enabled) { throw "AD disable returned but read-back still shows enabled. Stop and investigate partial state." }
} else {
    throw "Confirmation did not match. No change was made."
}

# SAFETY GATE [security-synced-cloud-gap-block]
# Target: the same synchronized Entra UPN and immutable cloud user ID
# Effect: blocks cloud sign-in during the directory-sync propagation gap
# Scope: one verified Entra identity after authoritative AD disable read-back
# Reversibility: R3 (CLAUDE.md, Risk-Classified Execution Policy, the R3 row, "disable"): reversible by a separate reviewed cloud re-enable after AD recovery
# Read-back: msgraph-client.js verify-account-enabled --user [USER_ID] --enabled false --change [CHANGE_ID] --execute
$requiredConfirmation = "BLOCK CLOUD SYNC GAP FOR $($cloudUser.UserPrincipalName) ID $($cloudUser.Id)"
$confirmation = Read-Host "Type '$requiredConfirmation' to confirm"
if ($confirmation -ceq $requiredConfirmation) {
    Update-MgUser -UserId $cloudUser.Id -AccountEnabled:$false -ErrorAction Stop
    $verifiedCloudUser = Get-MgUser -UserId $cloudUser.Id -Property AccountEnabled -ErrorAction Stop
    if ($verifiedCloudUser.AccountEnabled) { throw "Cloud block returned but read-back still shows enabled. Stop and investigate partial state." }
} else {
    throw "Confirmation did not match. No change was made."
}
```
</details>

<details>
<summary>PowerShell — revoke Microsoft Entra sessions for one user</summary>

```powershell
Connect-MgGraph -Scopes "User.RevokeSessions.All"
$upn = "[UPN]"
$sessionUser = Get-MgUser -UserId $upn -Property Id,UserPrincipalName -ErrorAction Stop
if ([string]::IsNullOrWhiteSpace([string]$sessionUser.Id) -or [string]$sessionUser.UserPrincipalName -cne $upn) { throw "The exact Entra identity was not resolved. No change was made." }
# SAFETY GATE [security-session-revoke]
# Target: canonical UPN and immutable ID in $sessionUser
# Effect: invalidates Entra refresh tokens and browser session cookies
# Scope: Entra-managed refresh tokens and browser cookies for one user; other app sessions can persist until expiry
# Reversibility: R2 (CLAUDE.md, Risk-Classified Execution Policy: a revocation fits no row cleanly, one object but no undo command, so it takes the higher of the two rows it touches, the multi-object or hard-to-reverse row): not reversible; the user must authenticate again
# Read-back: msgraph-client.js verify-sessions-revoked --user [USER_ID] --not-before [NOT_BEFORE] --change [CHANGE_ID] --execute
$requiredConfirmation = "REVOKE ENTRA SESSIONS FOR $($sessionUser.UserPrincipalName) ID $($sessionUser.Id)"
$confirmation = Read-Host "Type '$requiredConfirmation' to confirm"
if ($confirmation -ceq $requiredConfirmation) {
    $revocationAccepted = Revoke-MgUserSignInSession -UserId $sessionUser.Id -ErrorAction Stop
    if ($revocationAccepted.Value -ne $true) { throw "Entra did not acknowledge the revocation request. Current session state is unknown." }
} else {
    throw "Confirmation did not match. Entra sessions were not revoked."
}
```
</details>

<details>
<summary>PowerShell — read-only mailbox persistence checks</summary>

```powershell
Connect-ExchangeOnline
Get-InboxRule -Mailbox "[UPN]"                                       # look for malicious auto-forward/delete rules
Get-Mailbox "[UPN]" | Select ForwardingSmtpAddress,DeliverToMailboxAndForward  # check hidden forwarding
```
</details>

## 🔎 Read-back (read-only, after the person finishes)
The read-only Microsoft Graph connector (`scripts/adapters/msgraph-client.js`, GET only) proves the Entra steps. Use the object ID of `[UPN]` as `[USER_ID]`. For the read-back run with `--change [CHANGE_ID]` and `--not-before`, take as `[NOT_BEFORE]` the `approved_at` that `change-record.js approve` printed for that read-back's change (UTC), because a bound earlier than the approval is refused before the read.

```bash
# HUMAN-RUN read-only read-back of [security-session-revoke-portal] or [security-session-revoke]: passes only when the sessions are valid only from [NOT_BEFORE] on (vendor fact M-26)
node scripts/adapters/msgraph-client.js verify-sessions-revoked --user [USER_ID] --not-before [NOT_BEFORE] --change [CHANGE_ID] --execute
# HUMAN-RUN read-only read-back of [security-account-block]: passes only when Entra shows sign-in blocked
node scripts/adapters/msgraph-client.js verify-account-enabled --user [USER_ID] --enabled false --change [CHANGE_ID] --execute
# HUMAN-RUN read-only read-back of [security-synced-cloud-gap-block]: passes only when Entra shows sign-in blocked
node scripts/adapters/msgraph-client.js verify-account-enabled --user [USER_ID] --enabled false --change [CHANGE_ID] --execute
```

## ⚠️ Risk warning
- Source-authoritative account blocking prevents new authentication. The separate Entra revocation request invalidates refresh tokens/browser cookies after propagation, while current access tokens/app-issued sessions may persist; confirm the identity/evidence before either gate.
- Don't delete evidence before capturing it (screenshots/log export) — you'll need it for the incident report.
- Genuine breach with business/legal impact → escalate to leadership; deep cyber forensics → external IR/vendor support.

## ✅ Verification checklist
- [ ] The way in closed first: password reset through its separate gate, or sign-in blocked, at the resolved source of authority; then Entra refresh-token/browser-cookie revocation requested and checked after propagation; MFA remediated through its separate gate if compromised
- [ ] No malicious inbox rules / forwarding / OAuth grants remain
- [ ] Scope confirmed (other affected users handled)
- [ ] Audit log read for who else used the same path and for what was opened, downloaded, sent or shared onward; the severity in the report was written after that read, not before
- [ ] Phish purge, sender block, and CA remediation each [separately approved/verified under their own workflow / documented as not required]
- [ ] Incident documented (timeline + root cause)
- [ ] The security lead, security on-call or incident response team was named at the start and given what was seen, when, the account or device, and the evidence (rule a)

## 📝 Jira-ready note
> Resolved [date/time]. Security alert: [type] on `[UPN]`. Severity [low/med/high]. Containment verified: [source-authoritative block / Entra revocation checked after propagation / password or MFA action under its separate gate / not required]. Removed [N] verified malicious rules/forwarding; scope [N users]. Phish purge: [verified under its separate workflow / not required]. Sender block: [verified under its separate workflow / not required]. CA remediation: [verified under its separate workflow / not required]. Root cause: [cause]. Incident report: [attached / not required]. Time spent: [X] min.
