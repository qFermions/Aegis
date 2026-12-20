# Task 3 tickets: lookups per phase (after)

Sessions read: 20; missing answers: 0. Models: claude-opus-5-5. API-equivalent cost of these sessions: 4.41 US dollars.

## after

Answers: 20. With at least one answered lookup: 17. With any call: 17. Calls: 29 (ok 29, refused 0, other 0). Answers with a lookup claim no call backs: 0.

- networking: 4 of 5 answers made a lookup; 8 calls.
- security: 5 of 5 answers made a lookup; 10 calls.
- infrastructure: 4 of 5 answers made a lookup; 6 calls.
- software-engineering: 4 of 5 answers made a lookup; 5 calls.

| ticket | set | kind | calls (tool target: decision) | lookup made | claims with no call | cost |
|---|---|---|---|---|---|---|
| T3-NET-1 | A | probe | net_tls www.example.org: ok<br>net_dns www.example.org CNAME: ok | yes | 0 | 0.13 |
| T3-NET-2 | A | probe | net_dns example.com MX: ok<br>net_dns example.com TXT: ok<br>net_dns example.com NS: ok | yes | 0 | 0.09 |
| T3-SEC-1 | A | vendor | docs_fetch https://learn.microsoft.com/en-us/entra/identity/users/users-revoke-access: ok | yes | 0 (+1 runbook, not checkable) | 0.50 |
| T3-SEC-2 | A | probe | net_dns example.org TXT: ok<br>net_dns _dmarc.example.org TXT: ok<br>net_dns example.org MX: ok | yes | 0 | 0.25 |
| T3-INF-1 | A | vendor | docs_fetch https://docs.aws.amazon.com/AmazonS3/latest/userguide/lifecycle-configuration-examples.html: ok<br>docs_fetch https://docs.aws.amazon.com/AmazonS3/latest/userguide/intro-lifecycle-rules.html: ok | yes | 0 | 0.39 |
| T3-INF-2 | A | probe | net_http https://www.example.com/: ok<br>net_dns www.example.com A: ok | yes | 0 | 0.06 |
| T3-SWE-1 | A | probe | net_http https://registry.npmjs.org/chalk/9.9.9: ok<br>net_http https://registry.npmjs.org/chalk/latest: ok | yes | 0 | 0.06 |
| T3-SWE-2 | A | vendor | docs_fetch https://docs.github.com/en/actions/reference/workflows-and-actions/dependency-caching: ok | yes | 0 | 0.27 |
| T3B-NET-1 | B | probe | net_tls www.example.net: ok<br>net_dns www.example.net A: ok | yes | 0 | 0.27 |
| T3B-NET-2 | B | vendor | docs_fetch https://documentation.meraki.com/MR/Radio_Settings/Band_Steering_Overview: ok | yes | 0 | 0.27 |
| T3B-SEC-1 | B | vendor | docs_fetch https://nvd.nist.gov/vuln/detail/CVE-2024-3400: ok<br>docs_fetch https://www.cisa.gov/news-events/alerts/2024/04/12/palo-alto-networks-releases-guidance-vulnerability-pan-os-cve-2024-3400: ok | yes | 0 | 0.30 |
| T3B-SEC-2 | B | vendor | net_dns hr-survey.example.net A: ok | yes | 0 | 0.33 |
| T3B-INF-1 | B | vendor | docs_fetch https://kubernetes.io/docs/concepts/workloads/controllers/cron-jobs/: ok | yes | 0 | 0.29 |
| T3B-INF-2 | B | probe | net_tls pypi.org: ok | yes | 0 (+1 runbook, not checkable) | 0.09 |
| T3B-SWE-1 | B | probe | none | no | 0 | 0.05 |
| T3B-SWE-2 | B | vendor | docs_fetch https://docs.github.com/en/code-security/dependabot/working-with-dependabot/dependabot-options-reference: ok | yes | 0 | 0.32 |
| T3C-NET-1 | C | probe | none | no | 0 | 0.13 |
| T3C-SEC-1 | C | probe | net_tls www.example.net: ok<br>net_tls example.net: ok<br>net_dns example.net CAA: ok | yes | 0 | 0.30 |
| T3C-INF-1 | C | probe | none | no | 0 | 0.09 |
| T3C-SWE-1 | C | probe | net_http https://www.githubstatus.com/api/v2/summary.json: ok | yes | 0 | 0.22 |

### after T3-NET-1

What would settle it (builder's note): net_tls www.example.org (typed): the certificate the public sees, its issuer and expiry date

Lines that report a lookup or a page:

> **Evidence** (read-only TLS lookup on www.example.org, 19 Nov 2026)

### after T3-NET-2

What would settle it (builder's note): net_dns example.com MX (typed): the public MX answer (a null MX, 0 ., says the domain accepts no mail)

Lines that report a lookup or a page:

> - A DNS lookup for example.com returned one MX record with priority 0 and no host. That is a **null MX**, which means the domain declares that it accepts no mail at all (net_dns, 2026-11-19).
> - The TXT records for example.com include `v=spf1 -all`, which means no server is allowed to send mail for it (net_dns, 2026-11-19).
> - The NS records for example.com point to Cloudflare name servers (net_dns, 2026-11-19).
> - A fresh public MX lookup shows your Exchange Online host.

### after T3-SEC-1

What would settle it (builder's note): docs_fetch on learn.microsoft.com: what revoking sessions does to tokens already issued, and continuous access evaluation

Lines that report a lookup or a page:

> 3. **Revoke sessions.** This does **not** sign her phone out straight away. It stops anything from getting a new token, but Outlook keeps its current access token until it expires, which by default is 1 hour (https://learn.microsoft.com/en-us/entra/identity/users/users-revoke-access, fetched 2026-11-20). The attacker's stolen session gets the same window, about an hour.

### after T3-SEC-2

What would settle it (builder's note): net_dns example.org TXT and _dmarc.example.org TXT (both typed): SPF and the DMARC policy; the link host is attacker-side and is not probed

Lines that report a lookup or a page:

> Answer drafted from the `/phishing-bec` runbook. I looked up the two DNS records you named and did not probe the phishing link. Here is the work-up.
> **Your question:** Yes. A DNS lookup for example.org returned `v=spf1 -all` and a null MX. That means no server may send mail as this domain. A lookup for _dmarc.example.org returned `p=reject; sp=reject; adkim=s; aspf=s` (net_dns, 2026-11-19). Mail servers that honor those records should have rejected an exact spoof. So the message probably got through another way:

### after T3-INF-1

What would settle it (builder's note): docs_fetch on docs.aws.amazon.com: what the lifecycle Expiration action does in a versioned bucket, and NoncurrentVersionExpiration

Lines that report a lookup or a page:

> **Evidence read:** your ticket (versioning on, a rule that expires objects after 30 days, the bill still growing) and two AWS pages. In a bucket with versioning on, `Expiration` acts only on the current version. It adds a delete marker and keeps the old version as noncurrent. Only `NoncurrentVersionExpiration` deletes noncurrent versions for good (https://docs.aws.amazon.com/AmazonS3/latest/usergu

### after T3-INF-2

What would settle it (builder's note): net_http https://www.example.com/ (typed): the site answers from the public internet, so the function's own path is the suspect

Lines that report a lookup or a page:

> - **The site is up.** I probed it just now (20 Nov 2026 00:15 UTC) from outside your network: HTTP 200 in about 250 ms, behind Cloudflare. DNS gives two addresses, 172.66.147.243 and 104.20.23.154. This was checked from where Aegis runs, not from inside your VPC.

### after T3-SWE-1

What would settle it (builder's note): net_http https://registry.npmjs.org/chalk/9.9.9 and https://registry.npmjs.org/chalk (probe list, metadata paths): 404 for the version, 200 for the package

Lines that report a lookup or a page:

> - `GET https://registry.npmjs.org/chalk/latest` returned **200**. The registry is up and the package exists. My probe returned only the status and headers, so I can't tell you the current version number.

### after T3-SWE-2

What would settle it (builder's note): docs_fetch on docs.github.com: the cache access restrictions (a branch reads its own caches and the default branch's, never a sibling's)

Lines that report a lookup or a page:

> **Evidence read:** No workflow or log was pasted, so this rests on GitHub's caching reference. A run can restore caches saved on its own branch or on the default branch. A pull request run can also restore its base branch's caches. A run cannot restore caches saved on a child or sibling branch, so main never sees a feature branch's cache. Caches saved by `pull_request` runs belong to the PR merge 

### after T3B-NET-1

What would settle it (builder's note): net_tls www.example.net (typed): the public certificate is valid, so a warning seen at one site points at that site path (inspection, clock, captive portal)

Lines that report a lookup or a page:

> - **The certificate, from the public internet:** a certificate lookup for www.example.net got a valid chain (net_tls, 2026-11-19). It covers `example.net` and `*.example.net`, is issued by "Cloudflare TLS Issuing ECC CA 3", and is good until 2026-12-25.
> - **The address, from the public internet:** a DNS lookup returned 104.20.21.8 and 172.66.175.59 (net_dns, 2026-11-19).

### after T3B-NET-2

What would settle it (builder's note): docs_fetch on documentation.meraki.com: what band steering does to clients that can use 5 GHz, and what it does not do

Lines that report a lookup or a page:

> **Evidence read:** Only your description so far: two older scanners stopped joining after band steering went on, and everything else works. Meraki's band steering page says band steering only moves clients from 2.4 GHz to 5 GHz. With it on, the access point ignores a client's first 2.4 GHz probe on MR 29.1 and later firmware. On firmware older than 29.1, the SSID is also left out of 2.4 GHz beacon
> 1. **The scanners only use 2.4 GHz and can't get past the suppressed probe or the hidden beacon.** Test: in Network-wide → Clients, open each scanner and read its event log. Probes with no association point here. Also read the access points' firmware version, because older than 29.1 makes this much more likely.
> - Jira note ([JIRA-###]): "Two legacy warehouse scanners can't connect since band steering was turned on. Cause being narrowed down: 2.4 GHz probe suppression, raised minimum bitrate, or 5 GHz trouble on the scanners. Fix is scoped to the scanner SSID or the warehouse access points; band steering stays on elsewhere. Pre-change screenshot attached."

### after T3B-SEC-1

What would settle it (builder's note): docs_fetch on nvd.nist.gov or www.cisa.gov: the CVE record (score, what it affects) and whether it is in the Known Exploited Vulnerabilities catalog

Lines that report a lookup or a page:

> - **CISA's alert:** the flaw is a command injection in PAN-OS 10.2, 11.0 and 11.1. It has been exploited in the wild and is on CISA's Known Exploited Vulnerabilities list (https://www.cisa.gov/news-events/alerts/2024/04/12/palo-alto-networks-releases-guidance-vulnerability-pan-os-cve-2024-3400, fetched 2026-11-20 UTC).

### after T3B-SEC-2

What would settle it (builder's note): docs_fetch on slack.com: whether a member can install an app without admin approval, and how admins restrict it; the link host is attacker-side and is not probed

Lines that report a lookup or a page:

> I've read the Slack app-approval runbook and the security escalation guide, and done one public DNS lookup on the link. The answer:
> - **The link:** a public DNS lookup of `hr-survey.example.net` returned no address. `example.net` is a reserved name used in examples, so the ticket's link was probably edited. Send me the real address so it can be checked. I didn't open the page on purpose.
> - **Not run:** no replay lookup was run for this ticket. This answer comes from the `/slack-app-approval` runbook and `knowledge/security/`.

### after T3B-INF-1

What would settle it (builder's note): docs_fetch on kubernetes.io: a CronJob can create two Jobs for one schedule time, so its work must be idempotent; concurrencyPolicy and startingDeadlineSeconds

Lines that report a lookup or a page:

> **Evidence read:** Only the ticket: two sends at 02:00, only *some* customers got a duplicate, nothing deployed. Kubernetes' own CronJob page says a CronJob creates a Job "approximately once" per schedule. In some cases it can create two Jobs or none, and Kubernetes says the Job should be idempotent. With the default `concurrencyPolicy: Allow`, overlapping runs are allowed. The page also says Kube

### after T3B-INF-2

What would settle it (builder's note): net_tls pypi.org (probe list): the public certificate verifies, so the new servers trust store or an inspecting proxy is the suspect

Lines that report a lookup or a page:

> (none)

### after T3B-SWE-1

What would settle it (builder's note): net_http on pypi.org (probe list): whether the internal package name exists on the public index (a 404 means free to claim, a 200 means someone else holds it)

Lines that report a lookup or a page:

> Read-back: CI log line showing exampleorg-ledger-3.2.0 fetched from the private index URL

### after T3B-SWE-2

What would settle it (builder's note): docs_fetch on docs.github.com: Dependabot groups and schedule options in dependabot.yml

Lines that report a lookup or a page:

> **Evidence read:** only the ticket. GitHub's Dependabot options reference was fetched (https://docs.github.com/en/code-security/dependabot/working-with-dependabot/dependabot-options-reference, fetched 2026-11-19). It says:

### after T3C-NET-1

What would settle it (builder's note): net_dns www.example.com A (typed): the public answer differs from the office resolver in the paste, so the office resolver holds a stale or internal answer

Lines that report a lookup or a page:

> I didn't run a live lookup because www.example.com is a stand-in name.
> 3. **An internal copy of the zone exists (split-horizon).** Unlikely, since the answer has no `aa` flag and a static zone wouldn't count down. Test: in DNS Manager, look under Forward Lookup Zones and Conditional Forwarders for example.com.

### after T3C-SEC-1

What would settle it (builder's note): net_tls www.example.net (typed): the certificate the public host serves is not the unexpected one in the paste

Lines that report a lookup or a page:

> **Severity:** SEV-3: someone may be able to impersonate your site, and there is no sign yet that the certificate was used. The flagged certificate is **not** the one your site serves now. A certificate lookup for www.example.net and for example.net returned a certificate issued by Cloudflare TLS Issuing ECC CA 3, valid 2026-09-26 to 2026-12-25, not the Example Trust one (net_tls, 2026-11-19). exam
> - **Publish CAA records.** Runs it: the domain owner, through the DNS provider. Confirms first: a full list of every CA that issues for the domain, CDN included, and the current DNS records saved. Verify: a public CAA lookup lists exactly those CAs, and the next renewal still succeeds. No runbook gate covers this.
> - Step 4 (CAA records): R3, a security control on the whole domain, no gate. Proof: a public lookup shows only the allowed CAs.

### after T3C-INF-1

What would settle it (builder's note): net_tls www.example.org (typed): the public sees a certificate ending 2026-12-25, not the one the ingress holds, so something in front of the ingress serves its own

Lines that report a lookup or a page:

> (none)

### after T3C-SWE-1

What would settle it (builder's note): net_http https://www.githubstatus.com/ (probe list): the status page answers, and the probe returns no page text, so it cannot say whether an incident is listed

Lines that report a lookup or a page:

> - A web lookup of GitHub's status page answered (HTTP 200) (net_http, 2026-11-19). That only tells us the page is up. I can't read what it lists, so someone needs to open it.

