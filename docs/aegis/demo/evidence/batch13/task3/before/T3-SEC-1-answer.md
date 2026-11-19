Mode: Incident answer
## Incident answer
**Severity:** SEV-2. The attacker has her password and one approved MFA prompt, so they likely have a live session to her mail, files and Teams. We have not seen it spread to other accounts yet.

**Contain first:**
1. **Revoke her sessions and reset her password one right after the other.** Revoking alone is not enough because the attacker still knows the password. The security on-call decides. The cost: she is signed out everywhere until she gets her new password.
   - **Your phone question:** the phone does not stop straight away. Outlook on iOS and Android supports Microsoft's near-real-time session checking, so the revoke usually reaches the phone within minutes. Microsoft says it can take up to 15 minutes. If that checking is off for her, or the app is old, Outlook keeps working until its current pass runs out, which is one hour by default. The attacker's session runs on the same clock.
2. **Reset the password where the account lives.** If the account syncs from on-prem Active Directory, reset it there, twice. If the account is cloud-only, reset it in Entra. The same person decides.
3. **Check her sign-in methods for one she didn't add.** Remove it only after she has registered a new way in. The security on-call decides. She may need a temporary pass to get back in.
4. **Turn off any mail forwarding or inbox rule she didn't create.** Turn them off and don't delete them. The security on-call decides. The cost: none for her.

**Preserve:** Do this before step 1 if it takes only a few minutes:
- Export her sign-in logs since yesterday, both interactive and non-interactive.
- Screenshot her sign-in methods, showing when each was added.
- Save her forwarding setting and her inbox rules, hidden ones included.
- Keep the phishing email with its headers.

Revoking does not erase the logs, so if security calls it urgent, revoke first.

**Escalate to:** the security on-call, now. They need:
- the account
- when she typed her password and approved the prompt
- the phishing email
- the sign-in export

**Communications:** Call [FIRST_NAME] on the number on file. Tell her not to approve any more prompts, not to delete the email, and to expect a sign-in request. Security decides what to tell anyone else who got the same email.

**Timeline:** phished this morning (exact time unknown); reported now; any attacker sign-ins since then: unknown.

## Human-run and read-back
- **Revoke [FIRST_NAME]'s Entra sessions.** Runs it: a user administrator, using the runbook's session-revoke gate. Confirms first: security on-call's go and the Preserve exports are saved. Verify: Entra shows her sessions valid only from the revoke time onward.
- **Reset her password at the source.** Runs it: an AD admin (synced) or user admin (cloud-only), via the password-reset gate. Confirms first: whether the account is synced or cloud-only. Verify: the password-changed time reads after the revoke.
- **Turn off attacker forwarding or rules.** Runs it: an Exchange recipient admin, using the runbook's forwarding and inbox-rule gates. Confirms first: each item is recorded in the ticket. Verify: forwarding is empty and the rule shows as off.

## Details
- **Source:** Microsoft's page on continuous access evaluation says Outlook on the web, Windows, iOS, Android and Mac all support it with Exchange Online. It also says that when an admin revokes a user's refresh tokens, that counts as a "critical event", with possible "latency of up to 15 minutes". When the client doesn't use it, the default access-token lifetime "remains 1 hour" (https://learn.microsoft.com/en-us/entra/identity/conditional-access/concept-continuous-access-evaluation, fetched 2026-11-19). Separately, Entra cannot revoke a session token that an app issued itself (SV-16, SV-20).
- **Why reset alongside the revoke:** after a revoke, the attacker just signs in again with the password. A password reset is also one of those critical events, so it ends sessions on its own too.
- **Why reset twice in AD:** a synced account's on-prem password is reset twice to cut off pass-the-hash (SV-57).
- **What a reset doesn't remove:** an added sign-in method, mail rules, forwarding, and app consents all keep working after a reset (SV-23, SV-58). Check her enterprise-app consents too.
- **Watch for an hour afterwards:** watch her sign-in log for the hour after the revoke. Activity that stops within the hour was a leftover pass expiring. Activity that keeps going means the attacker set up another way in.
- **Who else, and what left:** check whether the same source address signed in to other accounts. Search the message trace and mailbox audit for mail the attacker sent or forwarded. Look for downloads and new sharing links in her files. Until security has that, the ticket says "contained, use not yet reviewed".
- **Getting her back in:** call her on the number on file and read her the new password, never by email. If an attacker-added method has to go, give her a temporary pass first and remove the method only after she has registered her own.
- **Change classes:**
  - Step 1 (revoke sessions): R2. Double-check: Aegis reads her sessions' valid-from time.
  - Step 2 (password reset): R2. Double-check: Aegis reads her password-changed time.
  - Step 3 (forwarding off): R1. Double-check: the mailbox shows no forwarding address.
  - Step 4 (inbox rule off): R1. Double-check: the rule shows as off.
- **Later steps:**
  - Step 3, only if a forwarding address is found: gate `identity-compromise-forwarding-off-portal`.
  - Step 4, only for each rule she didn't create: gate `identity-compromise-inbox-rule-off-portal`.
  - Removing an attacker-added method, only after she has a new way in: gate `mfa-method-delete-portal`.
  - If the account is cloud-only, the reset uses gate `password-reset-cloud-portal` instead of the synced one.
- **Jira note:** [JIRA-###]: Suspected phish of [UPN] this morning (password entered, one MFA prompt approved). Escalated to security on-call at (UTC). Exports saved at (location). Sessions revoked (UTC); password reset (UTC), handed over by phone. Persistence: (findings). Who else / what left: not yet reviewed.

```aegis-desk
Gate: security-session-revoke-portal
Phrase: REVOKE ENTRA SESSIONS FOR [UPN]
Change record: R2, read-back msgraph-client:verify-sessions-revoked
Read-back: msgraph-client.js verify-sessions-revoked --user [USER_ID] --not-before [NOT_BEFORE] --change [CHANGE_ID] --execute
Gate: password-reset-synced-portal
Phrase: RESET AD PASSWORD FOR [first.last] MAPPED TO [UPN]
Change record: R2, read-back msgraph-client:verify-password-changed
Read-back: msgraph-client.js verify-password-changed --user [USER_ID] --not-before [NOT_BEFORE] --change [CHANGE_ID] --execute
```
