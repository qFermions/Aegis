Mode: Incident answer
## Incident answer
**Severity:** SEV-2: a mailbox forwards all mail to an outside address its owner did not set up.
**Contain first:**
1. Turn off the forwarding rule. The mail admin decides; the owner's mail stays in the mailbox.
2. Reset the owner's password and sign them out everywhere. The security on-call decides; the owner signs in again.
**Preserve:** before step 1, export the rule with its creation time and the mailbox's audit log for the last 30 days.
**Escalate to:** the security on-call now. They need the mailbox, the outside address, when the rule was made and the export.
**Communications:** the owner hears that IT is securing the mailbox and should not reply to odd mail meanwhile.
**Timeline:** rule first seen this morning; reported now; when it was made: unknown until the export is read.

## Human-run and read-back
- **Turn off the forwarding rule.** Runs it: the mail admin. Confirms first: the rule and the audit log are exported. Verify: the mailbox lists no forwarding rule. No runbook gate covers this.
- **Reset the password and sign the owner out.** Runs it: the security on-call. Confirms first: the owner is reachable on a number on file. Verify: the sign-in log shows the old sessions ended. No runbook gate covers this.

```aegis-desk
Gate: none
```
