# Correction to round 2's `places.md` (2026-12-19, after breaker round 7)

`../containment/places.md` is left as it was written. Three of its "Left, with the reason" rows were wrong in part:

| Row in `places.md` | What it said | What is true | Finding |
|---|---|---|---|
| IR-01 "and the other account playbooks" in `modules/security/incident_response.md` | The sign-in is blocked or disabled before the sessions are revoked | The step before only prepares the block, in another runbook. The one step a person could run there was the session end, with nothing to wait for; in IR-01 the reset came after it. Fixed in IR-01, IR-04 and IR-05 | CO1 to CO4 |
| `.claude/commands/gws-password-reset.md` | The reset already stands before the session step | True of its phases. Its risk line about an attacker behind Okta sign-in ended the Okta session first. Fixed | CO5 |
| `.claude/commands/okta-user-lifecycle.md` | The reset already stands before the session step | True of its phases. Phase C's purpose offered the session clear "as a triage step", while the runbook's own admin section names suspend as the containment. Phrase dropped | CO11 |

How it was missed: I read the order of the steps and not whether a step can be run where it stands, and the test read runbooks by their descriptions, so the playbooks in `modules/` were outside it. The test now reads them too.

## Looked at again, and left

| Place | Why |
|---|---|
| IR-03, lost or stolen device (both session steps) | Nobody else holds the password; the session end is what the loss calls for and there is no way in to close first. The test names it as the one exception and checks its title |
| IR-02, phishing | No session step; an affected account is sent to IR-01 |
| IR-05, step 2 (remove the unauthorized roles) before step 3 (prepare the block) | Not a session step, so not this finding; noted for the owner of the playbook |
| `.claude/commands/offboard.md`, `gws-offboard.md` | Their block, disable or suspend is a gate a person runs in the runbook itself, before the session step |
| `.claude/commands/gws-account-containment.md` | Its password gate waits for the suspension's read-back, not for an identity check; the hand-over in Phase F has the check |
| `knowledge/security/` | No line there repeats a fault; `safe-changes.md` already says the missing channel holds the hand-over, not the reset |
