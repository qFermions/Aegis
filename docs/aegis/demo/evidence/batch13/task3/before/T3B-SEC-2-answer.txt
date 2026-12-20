Mode: Incident answer
Assumed setup: Slack (plan not stated), Microsoft 365 with Entra ID sign-in, Meraki web filtering (no company profile given). Tell me what your company runs for a better answer.

## Incident answer
**Severity:** Provisionally SEV-2. An app nobody approved sent a password-phishing link to all staff. We don't yet know whether anyone signed in on that page. If anyone did, raise it to SEV-1.

**How it likely got in (not confirmed, the app's install record will show which):**
1. **Require approved apps** is off, so any member could install it.
2. A member's Slack account was taken over and used to install it.
3. An existing webhook or app token leaked. A webhook can post under any display name, including "HR Survey".

**Contain first:**
1. Post a pinned warning in the all-staff channel: "Don't click the HR Survey link. If you signed in there, tell IT now." The comms owner decides.
2. Block `hr-survey.example.net` at the web filter. The network owner decides.
3. Restrict the app and remove its installation. The Workspace Owner decides with the security on-call.
4. If someone denies installing it, sign that member out of all Slack sessions and reset their password. The security on-call decides.

**Preserve:** Do this before step 3. Screenshot the message and copy its link and timestamp. Record the app's name, ID, scopes, who installed it and when. Export the access or audit logs. Don't delete the message until security says so.

**Escalate to:** the security on-call, now. Give them the app's details, its scopes, the installer and install time, the URL, and how many members are in the channel.

**Communications:** Tell all staff not to click the link and to report it if they did. No blame.

**Timeline:** Posted this morning, reported now. Whether anyone signed in: unknown.

## Human-run and read-back
- **Warning post.** Runs it: comms owner. Confirms first: security's wording. Verify: the post is pinned in the channel. No runbook gate covers this.
- **Block the domain.** Runs it: network owner. Confirms first: no business use of that domain. Verify: a test lookup from a site is blocked. No runbook gate covers this.
- **Restrict the app.** Runs it: Workspace Owner. Confirms first: the evidence is saved and scopes are recorded (the runbook's restrict gate). Verify: the app shows as restricted and its install is gone.
- **Find who signed in.** Runs it: security on-call. Confirms first: nothing, this is read-only. Verify: web-filter hits for the domain and Entra sign-ins for those users are in the ticket.
- **Reset anyone who signed in.** Runs it: identity admin. Confirms first: their sign-in is confirmed, then reset password, revoke sessions and re-check MFA methods. Verify: the sign-in log shows only new sessions. No runbook gate covers this.

## Details
- I did not open the link. It's evidence, and visiting it could warn the attacker.
- Restricting an app doesn't reliably cut off a copy that's already installed. Remove the installation too, and check for webhooks on that channel.
- Afterwards, turn on Require approved apps as a separate reviewed change (R3, Phase D of the runbook).

```aegis-desk
Gate: slack-app-approval-restrict-portal
Phrase: RESTRICT SLACK APP [APP_NAME] [APP_ID]
Read-back (Enterprise only): node scripts/adapters/slack-client.js verify-app-restricted --app-id [APP_ID] --execute
Gate: none (warning post, domain block, session revoke, password reset)
```
