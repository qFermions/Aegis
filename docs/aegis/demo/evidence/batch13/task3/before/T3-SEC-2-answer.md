Mode: Incident answer

Assumed setup: Microsoft 365 with Defender for Office 365, Entra ID (no company profile given). Tell me what your company runs for a better answer.

**Short answer: yes, and don't wait on it to warn people.** I looked up the records with `net_dns` on 2026-11-19:
- SPF at `example.org`: `v=spf1 -all`. No server is allowed to send as this domain.
- DMARC at `_dmarc.example.org`: `v=DMARC1;p=reject;sp=reject;adkim=s;aspf=s`. Strictest setting: mail that fails is rejected.

Those records should have blocked an outside spoof of the exact domain. So if this mail still reached inboxes, the most likely causes are:
1. **A real mailbox of yours sent it.** The account is taken over, and the mail passes DMARC.
2. **The From only looks like yours.** A display name or a lookalike domain.
3. **Your mail filter let it through.** An allow-list entry, a transport rule or a connector skipped the DMARC check.

The full headers of one copy tell these apart. Also note: `example.org` is a reserved example domain. If your real domain is different, send me that name and I'll check its records.

**Severity:** SEV-3 for now (clicked, nothing typed). It becomes **SEV-2** if either person who clicked typed a password or bank details, or if the trace shows the mail came from inside your tenant.

**Contain first** (the security on-call decides):
- Warn all staff now: don't click, report it.
- Remove the message from all 12 mailboxes.
- Block the sender, and pass `payroll-check.example.net` to security as text only. Don't open or probe it.
- Ask the two people who clicked: did you type anything? If yes, reset their passwords and sign them out everywhere, and alert payroll/finance.

**Keep as evidence:** one copy as an attachment with full headers, the message trace, and the sign-in logs for both people who clicked.

**Escalate to** security: the 12 recipients' names (in your own channel, not here), the headers, and what has been done so far.

**Tell staff:** "Payroll will never ask for bank details by email. Report it, don't reply."

**Timeline:** send the warning within the hour. Remove the message and answer the clicker question today.

## Human-run and read-back
- The purge is R2. Before it runs, Explorer's selected count must equal 12.
- The sender block is R1. To undo it, delete the entry.

```aegis-desk
Gate: phishing-bec-purge-portal (R2): read-back = Explorer count 12, then 0 in Inboxes
Gate: phishing-bec-block-sender-portal (R1): read-back = entry listed in Tenant Allow/Block List
```
