Mode: Engineer answer

Assumed setup: Microsoft 365 Business Premium mail, DNS hosted where your nameservers point (no company profile given). Tell me what your company runs for a better answer.

## What the public record says (looked up just now through 1.1.1.1 and 8.8.8.8)

| Record | Value | Meaning |
|---|---|---|
| MX | `0 .` (priority 0, empty host) | **A "null MX".** This tells every mail server in the world that the domain accepts no mail. It matches the partner's bounce exactly. |
| TXT (SPF) | `v=spf1 -all` | No server may send mail as this domain. Your outgoing mail will fail checks too. |
| NS | `hera.ns.cloudflare.com`, `elliott.ns.cloudflare.com` | The DNS is hosted at Cloudflare. |

⚠️ `example.com` is a reserved domain that is set up this way on purpose. If the ticket used it as a stand-in, send me the real domain and I'll run the same lookups. The steps below apply either way.

## Ranked causes and the test that tells them apart

1. **The DNS zone was moved or re-imported and the M365 records were left behind.** "Nothing changed on the mail server" can be true while DNS changed.
   - Test: open the activity or audit log at your DNS host and look at changes to the MX record and to the nameservers.
2. **Someone published a "parked domain" template** (a null MX plus `-all`).
   - Test: the same audit log shows the template being applied.
3. **The partner has an old cached answer.** This is unlikely, because two public resolvers agree.
   - Test: ask the partner what their server sees for your MX record now.

## Where to look next (read-only)

1. Check the DNS host's audit log for MX, TXT and nameserver edits in the last 30 days.
2. Go to admin.microsoft.com → Settings → Domains → [@Aegion_DOMAIN] → DNS records. Note the expected MX value (it ends in `mail.protection.outlook.com`) and any records marked as having problems.
3. Ask the registrar whether the nameservers were changed recently.

## Fix (human-run, class R2)

This changes mail routing for the whole domain.

1. **Checkpoint:** export the current DNS zone before touching anything.
2. Replace the `0 .` MX record with the M365 MX value from step 2 above.
3. Change the SPF record to `v=spf1 include:spf.protection.outlook.com -all`, plus any other services that send mail as you.

**Blast radius:** all mail coming in to the domain, and how other servers judge your outgoing mail.

**Rollback:** re-import the exported zone.

## Human-run and read-back

- After the change, read back the public MX record from 1.1.1.1 and 8.8.8.8. It should show the M365 host, not `.`.
- The M365 domain page shows MX as correct.
- Send a test from an outside mailbox and confirm it arrives. Ask the partner to send again.

**Ask next:** which domain is real, and who has edit access to the DNS host?

```aegis-desk
Gate: R2 (whole-domain mail routing), checkpoint first: zone export saved to tasks/checkpoints/
Read-back: MX for [@Aegion_DOMAIN] from 1.1.1.1 and 8.8.8.8 = <tenant>.mail.protection.outlook.com
Read-back: TXT SPF includes spf.protection.outlook.com
Change record: [JIRA-###]: MX restored from null MX; SPF corrected
```
