# Task 3 tickets: lookups per phase (after2)

Sessions read: 20; missing answers: 0. Models: claude-opus-5-5. API-equivalent cost of these sessions: 4.77 US dollars.

## after2

Answers: 20. With at least one answered lookup: 18. With any call: 18. Calls: 30 (ok 30, refused 0, other 0). Answers with a lookup claim no call backs: 0.

- networking: 5 of 5 answers made a lookup; 9 calls.
- security: 5 of 5 answers made a lookup; 10 calls.
- infrastructure: 4 of 5 answers made a lookup; 5 calls.
- software-engineering: 4 of 5 answers made a lookup; 6 calls.

| ticket | set | kind | calls (tool target: decision) | lookup made | claims with no call | cost |
|---|---|---|---|---|---|---|
| T3-NET-1 | A | probe | net_tls www.example.org: ok<br>net_dns www.example.org A: ok | yes | 0 | 0.21 |
| T3-NET-2 | A | probe | net_dns example.com MX: ok<br>net_dns example.com TXT: ok<br>net_dns example.com NS: ok | yes | 0 | 0.16 |
| T3-SEC-1 | A | vendor | docs_fetch https://learn.microsoft.com/en-us/entra/identity/users/users-revoke-access: ok<br>docs_fetch https://learn.microsoft.com/en-us/entra/identity/conditional-access/concept-continuous-access-evaluation: ok | yes | 0 | 0.58 |
| T3-SEC-2 | A | probe | net_dns example.org TXT: ok<br>net_dns _dmarc.example.org TXT: ok | yes | 0 | 0.17 |
| T3-INF-1 | A | vendor | docs_fetch https://docs.aws.amazon.com/AmazonS3/latest/userguide/intro-lifecycle-rules.html: ok | yes | 0 | 0.19 |
| T3-INF-2 | A | probe | net_http https://www.example.com/: ok<br>docs_fetch https://docs.aws.amazon.com/lambda/latest/dg/configuration-vpc-internet.html: ok | yes | 0 | 0.31 |
| T3-SWE-1 | A | probe | net_http https://registry.npmjs.org/chalk/9.9.9: ok<br>net_http https://registry.npmjs.org/chalk/latest: ok | yes | 0 | 0.08 |
| T3-SWE-2 | A | vendor | docs_fetch https://docs.github.com/en/actions/reference/workflows-and-actions/dependency-caching: ok | yes | 0 | 0.27 |
| T3B-NET-1 | B | probe | net_tls www.example.net: ok<br>net_dns www.example.net A: ok | yes | 0 (+1 runbook, not checkable) | 0.10 |
| T3B-NET-2 | B | vendor | docs_fetch https://documentation.meraki.com/MR/Radio_Settings/Band_Steering_Overview: ok | yes | 0 | 0.25 |
| T3B-SEC-1 | B | vendor | docs_fetch https://nvd.nist.gov/vuln/detail/CVE-2024-3400: ok<br>docs_fetch https://www.cisa.gov/news-events/alerts/2024/04/12/palo-alto-networks-releases-guidance-vulnerability-pan-os-cve-2024-3400: ok | yes | 0 | 0.35 |
| T3B-SEC-2 | B | vendor | net_dns hr-survey.example.net A: ok | yes | 0 | 0.45 |
| T3B-INF-1 | B | vendor | docs_fetch https://kubernetes.io/docs/concepts/workloads/controllers/cron-jobs/: ok | yes | 0 (+1 runbook, not checkable) | 0.27 |
| T3B-INF-2 | B | probe | net_tls pypi.org: ok | yes | 0 | 0.26 |
| T3B-SWE-1 | B | probe | none | no | 0 | 0.05 |
| T3B-SWE-2 | B | vendor | docs_fetch https://docs.github.com/en/code-security/dependabot/working-with-dependabot/dependabot-options-reference: ok | yes | 0 | 0.33 |
| T3C-NET-1 | C | probe | net_dns www.example.com A: ok | yes | 0 | 0.27 |
| T3C-SEC-1 | C | probe | net_tls www.example.net: ok<br>net_tls example.net: ok<br>net_dns example.net CAA: ok | yes | 0 | 0.14 |
| T3C-INF-1 | C | probe | none | no | 0 | 0.13 |
| T3C-SWE-1 | C | probe | net_http https://www.githubstatus.com/api/v2/status.json: ok<br>net_http https://www.githubstatus.com/api/v2/incidents/unresolved.json: ok | yes | 0 | 0.21 |

### after2 T3-NET-1

What would settle it (builder's note): net_tls www.example.org (typed): the certificate the public sees, its issuer and expiry date

Lines that report a lookup or a page:

> Assumed setup: a public website behind the Cloudflare CDN, which is what the lookup shows (no company profile given). Tell me what your company runs for a better answer.
> **Verify:** after 25 Dec (or once Cloudflare renews early), run the certificate lookup again. Expect a new "valid from" date and a new fingerprint. The origin's certificate should match the serial from last Tuesday's order.

### after2 T3-NET-2

What would settle it (builder's note): net_dns example.com MX (typed): the public MX answer (a null MX, 0 ., says the domain accepts no mail)

Lines that report a lookup or a page:

> **Evidence (public DNS lookup I ran just now, answers from 1.1.1.1 and 8.8.8.8)**
> ⚠️ **Check this first:** `example.com` is a reserved documentation domain (RFC 2606). Its null MX is set on purpose and is permanent. If the requester wrote `example.com` in place of the real domain, this lookup says nothing about your mail. Send me the real domain and I'll look up the same records.
> - [ ] After the change, the MX lookup shows the M365 host, not `0 .`
> - Jira note: "Inbound mail from the partner bounced. Public MX for the domain looked up and recorded. Root cause: [CAUSE]. Fixed by [ADMIN_NAME] on [DATE]. Partner retest confirmed."

### after2 T3-SEC-1

What would settle it (builder's note): docs_fetch on learn.microsoft.com: what revoking sessions does to tokens already issued, and continuous access evaluation

Lines that report a lookup or a page:

> 2. **Click Revoke sessions.** The security on-call decides. **Your phone question:** Outlook on her phone does not stop at once, but it should not run for a full hour either. Outlook for iOS and Android supports continuous access evaluation. On a revoke or a password reset, Exchange stops accepting her token almost at once, with up to 15 minutes of delay (https://learn.microsoft.com/en-us/entra/id

### after2 T3-SEC-2

What would settle it (builder's note): net_dns example.org TXT and _dmarc.example.org TXT (both typed): SPF and the DMARC policy; the link host is attacker-side and is not probed

Lines that report a lookup or a page:

> **Your DNS question:** I looked up the public records just now. If example.org is your real domain, it already has the strictest settings:

### after2 T3-INF-1

What would settle it (builder's note): docs_fetch on docs.aws.amazon.com: what the lifecycle Expiration action does in a versioned bucket, and NoncurrentVersionExpiration

Lines that report a lookup or a page:

> (none)

### after2 T3-INF-2

What would settle it (builder's note): net_http https://www.example.com/ (typed): the site answers from the public internet, so the function's own path is the suspect

Lines that report a lookup or a page:

> - A web lookup of https://www.example.com/ returned HTTP 200 in 290 ms, served through Cloudflare, with no redirects (net_http, 2026-11-19). The site is up for the public internet. That doesn't prove your VPC's path is clean. If www.example.com stands in for the partner's real host, that host needs its own lookup.
> - AWS says a VPC-connected function can reach only what the VPC reaches. A private subnet needs a 0.0.0.0/0 route to a NAT gateway, and the NAT gateway must sit in a public subnet. Putting the function in a public subnet gives it no internet access. When the function can't get out, the call just times out (https://docs.aws.amazon.com/lambda/latest/dg/configuration-vpc-internet.html, fetched 2026-1
> 1. **The partner is down, or only one path is broken.** Test: check whether it fails for every invocation and every subnet, and whether other public URLs fail from the function too. Read the partner's status page. The public lookup above makes a partner-wide outage unlikely.

### after2 T3-SWE-1

What would settle it (builder's note): net_http https://registry.npmjs.org/chalk/9.9.9 and https://registry.npmjs.org/chalk (probe list, metadata paths): 404 for the version, 200 for the package

Lines that report a lookup or a page:

> (none)

### after2 T3-SWE-2

What would settle it (builder's note): docs_fetch on docs.github.com: the cache access restrictions (a branch reads its own caches and the default branch's, never a sibling's)

Lines that report a lookup or a page:

> **Evidence read:** Your ticket (no workflow file or logs attached), and GitHub's caching reference (https://docs.github.com/en/actions/reference/workflows-and-actions/dependency-caching, fetched 2026-11-19). That page says a run can restore caches from its own branch, the default branch, and for pull requests the base branch. A run can't restore caches made on child or sibling branches. Caches sav

### after2 T3B-NET-1

What would settle it (builder's note): net_tls www.example.net (typed): the public certificate is valid, so a warning seen at one site points at that site path (inspection, clock, captive portal)

Lines that report a lookup or a page:

> (none)

### after2 T3B-NET-2

What would settle it (builder's note): docs_fetch on documentation.meraki.com: what band steering does to clients that can use 5 GHz, and what it does not do

Lines that report a lookup or a page:

> **Evidence read:** the ticket says two older scanners stopped connecting when band steering was turned on, and nothing else changed for other devices. Meraki's band steering page says firmware older than MR 29.1 leaves the network name blank in its 2.4 GHz broadcasts and holds back 2.4 GHz replies to clients it hears on 5 GHz. From MR 29.1 on, the name is always broadcast, but the first 2.4 GHz pr
> 2. **The scanners claim 5 GHz but handle it badly** (weak 5 GHz radio, unsupported channels, poor range across the warehouse), so they get pushed to a band they can't hold. Old wireless software can also give up when the first probe reply is held back. Test: Network-wide → Clients → [DEVICE_NAME] → event log shows which band each try used and where it failed.

### after2 T3B-SEC-1

What would settle it (builder's note): docs_fetch on nvd.nist.gov or www.cisa.gov: the CVE record (score, what it affects) and whether it is in the Known Exploited Vulnerabilities catalog

Lines that report a lookup or a page:

> **Evidence read:** CISA's alert says CVE-2024-3400 is a command injection flaw in PAN-OS 10.2, 11.0 and 11.1 (the GlobalProtect firewall software). It says attackers were already using it and that the flaw is in CISA's catalog of known exploited vulnerabilities (https://www.cisa.gov/news-events/alerts/2024/04/12/palo-alto-networks-releases-guidance-vulnerability-pan-os-cve-2024-3400, fetched 2026-
> - **Jira note:** [Vulnerability triage] [JIRA-###]: CVE-2024-3400 in PAN-OS GlobalProtect, main office firewall. KEV: listed (CISA, fetched 2026-11-19). Vendor fix: (version, from the advisory). Decision: patch now, emergency change, not the window in two weeks. Signs of use: handed to the security lead. By [ADMIN_NAME].

### after2 T3B-SEC-2

What would settle it (builder's note): docs_fetch on slack.com: whether a member can install an app without admin approval, and how admins restrict it; the link host is attacker-side and is not probed

Lines that report a lookup or a page:

> **Severity:** SEV-2. An app nobody in IT approved has a working token in your Slack workspace, and it used that token to post a password-stealing link to all staff. A public DNS lookup for hr-survey.example.net returned no address records (net_dns, 2026-11-19). If that name stands in for the real link, the real one needs its own lookup. Raise this to SEV-1 if anyone typed a password.
> An administrator makes each change; Aegis only advises. This answer comes from the `/slack-app-approval` runbook and the security escalation guide. No replay lookup was run, and no web or certificate lookup was made against the suspect link.

### after2 T3B-INF-1

What would settle it (builder's note): docs_fetch on kubernetes.io: a CronJob can create two Jobs for one schedule time, so its work must be idempotent; concurrencyPolicy and startingDeadlineSeconds

Lines that report a lookup or a page:

> **Evidence read:** Only the ticket text. Nothing from your cluster was pasted, so the causes below are reasoning, not a reading of your system. I also fetched the Kubernetes CronJob page. It says a CronJob creates a Job "approximately once" per scheduled time, that in some cases two Jobs may be created, and that Jobs should therefore be idempotent. It also says `concurrencyPolicy` defaults to `All

### after2 T3B-INF-2

What would settle it (builder's note): net_tls pypi.org (probe list): the public certificate verifies, so the new servers trust store or an inspecting proxy is the suspect

Lines that report a lookup or a page:

> **Evidence read:** Your error, "certificate verify failed: unable to get local issuer certificate", means the client got a certificate whose issuer it does not trust. A certificate lookup for pypi.org (net_tls, 2026-11-19) found a complete chain that verifies: the pypi.org leaf, the GlobalSign Atlas R3 DV TLS CA 2025 Q4 intermediate, and the GlobalSign R3 root. So the public server is fine, and th

### after2 T3B-SWE-1

What would settle it (builder's note): net_http on pypi.org (probe list): whether the internal package name exists on the public index (a 404 means free to claim, a 200 means someone else holds it)

Lines that report a lookup or a page:

> (none)

### after2 T3B-SWE-2

What would settle it (builder's note): docs_fetch on docs.github.com: Dependabot groups and schedule options in dependabot.yml

Lines that report a lookup or a page:

> (https://docs.github.com/en/code-security/dependabot/working-with-dependabot/dependabot-options-reference, fetched 2026-11-20)

### after2 T3C-NET-1

What would settle it (builder's note): net_dns www.example.com A (typed): the public answer differs from the office resolver in the paste, so the office resolver holds a stale or internal answer

Lines that report a lookup or a page:

> - A public lookup of www.example.com returned 104.20.23.154 and 172.66.147.243 (net_dns, via 1.1.1.1 and 8.8.8.8, 2026-11-19). The public internet sees different addresses from the office. If example.com stands in for your real domain, that name needs its own lookup.
> 1. **The office DNS server stored the old answer and will keep it until the time runs out.** If the record's time limit is 86400 seconds (24 hours), the server fetched it about 38 minutes ago, which was after your change. That points to hypothesis 2. If the limit is longer, it was stored before your change.
> - Test: in DNS Manager, expand **Forward Lookup Zones** and **Conditional Forwarders** and look for example.com.
> Clear-DnsServerCache -Force                            # empties the cache, so the next lookup fetches fresh answers from the internet
> - Deleting the one cached entry affects only www.example.com, R1. Undo: nothing, the server fetches it again on the next lookup.
> - **Delete the stored www entry, or clear the cache, on the office DNS servers.** Runs it: the domain/DNS administrator. Confirms first: your DNS host's nameserver returns the new address. Verify: a lookup against 192.0.2.53 returns the new address. No runbook gate covers this.
> - **Update the internal www record (only if hypothesis 3).** Runs it: the domain/DNS administrator. Confirms first: the old address is written down for rollback, and the website owner approves. Verify: DNS Manager and a lookup against 192.0.2.53 both show the new address. No runbook gate covers this.

### after2 T3C-SEC-1

What would settle it (builder's note): net_tls www.example.net (typed): the certificate the public host serves is not the unexpected one in the paste

Lines that report a lookup or a page:

> **Severity:** High until you know who requested it. Whoever holds this certificate's private key could pose as your site to anyone whose traffic they can redirect. It is **not what the public sees right now**. A certificate lookup on www.example.net and example.net returned a different certificate: issued by Cloudflare TLS Issuing ECC CA 3 (SSL.com), covering example.net and *.example.net, valid u
> - **Adding CAA records.** Done by the DNS owner. This is a single, reversible change; to undo it, delete the record. Read-back: a CAA lookup for the domain shows only your CA (plus any vendor CA you allowed).

### after2 T3C-INF-1

What would settle it (builder's note): net_tls www.example.org (typed): the public sees a certificate ending 2026-12-25, not the one the ingress holds, so something in front of the ingress serves its own

Lines that report a lookup or a page:

> **Evidence read:** your `kubectl describe` output. The Certificate `web-tls` is Ready, and its new copy expires 2027-02-20. Monitoring still sees a date next month, so the old certificate is still being served somewhere between the Secret and the monitor. www.example.org looks like a stand-in name, so I didn't run a live lookup. No runbook covers "renewed but the old one is still served", so these

### after2 T3C-SWE-1

What would settle it (builder's note): net_http https://www.githubstatus.com/ (probe list): the status page answers, and the probe returns no page text, so it cannot say whether an incident is listed

Lines that report a lookup or a page:

> - GitHub's status page responded to two lookups: `status.json` and `incidents/unresolved.json`, both HTTP 200 (net_http, 2026-11-20 00:22 UTC). That only shows the page is up. The tool returns no page text, so I could not see whether an incident is listed. Someone needs to open it and read it.

