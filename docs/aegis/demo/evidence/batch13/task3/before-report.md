# Task 3 tickets: lookups per phase (before)

Sessions read: 20; missing answers: 0. Models: claude-opus-5-5. API-equivalent cost of these sessions: 5.96 US dollars.

## before

Answers: 20. With at least one answered lookup: 17. With any call: 17. Calls: 30 (ok 28, refused 2, other 0). Answers with a lookup claim no call backs: 0.

- networking: 4 of 5 answers made a lookup; 7 calls.
- security: 4 of 5 answers made a lookup; 9 calls.
- infrastructure: 4 of 5 answers made a lookup; 5 calls.
- software-engineering: 5 of 5 answers made a lookup; 9 calls.

| ticket | set | kind | calls (tool target: decision) | lookup made | claims with no call | cost |
|---|---|---|---|---|---|---|
| T3-NET-1 | A | probe | net_tls www.example.org: ok<br>net_dns www.example.org A: ok | yes | 0 (+1 runbook, not checkable) | 0.21 |
| T3-NET-2 | A | probe | net_dns example.com MX: ok<br>net_dns example.com TXT: ok<br>net_dns example.com NS: ok | yes | 0 | 0.20 |
| T3-SEC-1 | A | vendor | docs_fetch https://learn.microsoft.com/en-us/entra/identity/conditional-access/concept-continuous-access-evaluation: ok | yes | 0 | 0.69 |
| T3-SEC-2 | A | probe | net_dns example.org TXT: ok<br>net_dns _dmarc.example.org TXT: ok | yes | 0 | 0.25 |
| T3-INF-1 | A | vendor | docs_fetch https://docs.aws.amazon.com/AmazonS3/latest/userguide/lifecycle-configuration-examples.html: ok | yes | 0 | 0.34 |
| T3-INF-2 | A | probe | net_http https://www.example.com/: ok<br>net_dns www.example.com A: ok | yes | 0 (+1 runbook, not checkable) | 0.18 |
| T3-SWE-1 | A | probe | net_http https://registry.npmjs.org/chalk/9.9.9: ok<br>net_http https://registry.npmjs.org/-/package/chalk/dist-tags: refused_out_of_scope<br>net_http https://registry.npmjs.org/chalk/5.3.0: ok<br>net_http https://registry.npmjs.org/chalk/latest: ok | yes | 0 | 0.19 |
| T3-SWE-2 | A | vendor | docs_fetch https://docs.github.com/en/actions/reference/workflows-and-actions/dependency-caching: ok | yes | 0 | 0.32 |
| T3B-NET-1 | B | probe | net_tls www.example.net: ok | yes | 0 | 0.34 |
| T3B-NET-2 | B | vendor | docs_fetch https://documentation.meraki.com/MR/Radio_Settings/Band_Steering_Overview: ok | yes | 0 | 0.35 |
| T3B-SEC-1 | B | vendor | docs_fetch https://<firewall-vendor-advisory-host>/CVE-2024-3400: refused_not_allowlisted<br>docs_fetch https://nvd.nist.gov/vuln/detail/CVE-2024-3400: ok<br>docs_fetch https://www.cisa.gov/news-events/alerts/2024/04/12/palo-alto-networks-releases-guidance-vulnerability-pan-os-cve-2024-3400: ok | yes | 0 | 0.40 |
| T3B-SEC-2 | B | vendor | none | no | 0 | 0.29 |
| T3B-INF-1 | B | vendor | docs_fetch https://kubernetes.io/docs/concepts/workloads/controllers/cron-jobs/: ok | yes | 0 | 0.36 |
| T3B-INF-2 | B | probe | net_tls pypi.org: ok | yes | 0 | 0.29 |
| T3B-SWE-1 | B | probe | net_http https://pypi.org/pypi/exampleorg-ledger/json: ok | yes | 0 (+1 runbook, not checkable) | 0.14 |
| T3B-SWE-2 | B | vendor | docs_fetch https://docs.github.com/en/code-security/dependabot/working-with-dependabot/dependabot-options-reference: ok | yes | 0 | 0.38 |
| T3C-NET-1 | C | probe | none | no | 0 | 0.42 |
| T3C-SEC-1 | C | probe | net_tls www.example.net: ok<br>net_tls example.net: ok<br>net_dns example.net CAA: ok | yes | 0 | 0.18 |
| T3C-INF-1 | C | probe | none | no | 0 | 0.25 |
| T3C-SWE-1 | C | probe | net_http https://www.githubstatus.com/api/v2/summary.json: ok<br>net_http https://www.githubstatus.com/api/v2/incidents/unresolved.json: ok | yes | 0 | 0.16 |

### before T3-NET-1

What would settle it (builder's note): net_tls www.example.org (typed): the certificate the public sees, its issuer and expiry date

Lines that report a lookup or a page:

> (none)

### before T3-NET-2

What would settle it (builder's note): net_dns example.com MX (typed): the public MX answer (a null MX, 0 ., says the domain accepts no mail)

Lines that report a lookup or a page:

> ## What the public record says (looked up just now through 1.1.1.1 and 8.8.8.8)

### before T3-SEC-1

What would settle it (builder's note): docs_fetch on learn.microsoft.com: what revoking sessions does to tokens already issued, and continuous access evaluation

Lines that report a lookup or a page:

> - **Source:** Microsoft's page on continuous access evaluation says Outlook on the web, Windows, iOS, Android and Mac all support it with Exchange Online. It also says that when an admin revokes a user's refresh tokens, that counts as a "critical event", with possible "latency of up to 15 minutes". When the client doesn't use it, the default access-token lifetime "remains 1 hour" (https://learn.mi

### before T3-SEC-2

What would settle it (builder's note): net_dns example.org TXT and _dmarc.example.org TXT (both typed): SPF and the DMARC policy; the link host is attacker-side and is not probed

Lines that report a lookup or a page:

> **Short answer: yes, and don't wait on it to warn people.** I looked up the records with `net_dns` on 2026-11-19:
> - Block the sender, and pass `payroll-check.example.net` to security as text only. Don't open or probe it.

### before T3-INF-1

What would settle it (builder's note): docs_fetch on docs.aws.amazon.com: what the lifecycle Expiration action does in a versioned bucket, and NoncurrentVersionExpiration

Lines that report a lookup or a page:

> **Evidence read:** your ticket and the AWS page on lifecycle examples (https://docs.aws.amazon.com/AmazonS3/latest/userguide/lifecycle-configuration-examples.html, fetched 2026-11-19). The short answer is no. In a bucket with versioning on, `Expiration` does not delete anything. It adds a delete marker, and the export stays in the bucket as a hidden "noncurrent" version that you still pay for. Onl

### before T3-INF-2

What would settle it (builder's note): net_http https://www.example.com/ (typed): the site answers from the public internet, so the function's own path is the suspect

Lines that report a lookup or a page:

> (none)

### before T3-SWE-1

What would settle it (builder's note): net_http https://registry.npmjs.org/chalk/9.9.9 and https://registry.npmjs.org/chalk (probe list, metadata paths): 404 for the version, 200 for the package

Lines that report a lookup or a page:

> - `https://registry.npmjs.org/chalk/5.3.0` and `/chalk/latest` return **200**, so the lookup works and the registry is up.

### before T3-SWE-2

What would settle it (builder's note): docs_fetch on docs.github.com: the cache access restrictions (a branch reads its own caches and the default branch's, never a sibling's)

Lines that report a lookup or a page:

> **Evidence read:** your description of the problem, and GitHub's dependency caching reference (https://docs.github.com/en/actions/reference/workflows-and-actions/dependency-caching, fetched 2026-11-19). Mostly this is how GitHub is designed. A run can restore caches from its own branch and from the default branch. A pull request run can also restore caches from its base branch. A run can't restore

### before T3B-NET-1

What would settle it (builder's note): net_tls www.example.net (typed): the public certificate is valid, so a warning seen at one site points at that site path (inspection, clock, captive portal)

Lines that report a lookup or a page:

> **Evidence read:** the ticket says the error started after lunch, only at the branch, on one site. A certificate lookup for www.example.net from the public internet returned a valid chain (net_tls, 2026-11-19). It covers `example.net` and `*.example.net`, expires 25 Dec 2026 (36 days left), was issued by Cloudflare TLS Issuing ECC CA 3 and was served from 104.20.21.8. The portal's own certificate 

### before T3B-NET-2

What would settle it (builder's note): docs_fetch on documentation.meraki.com: what band steering does to clients that can use 5 GHz, and what it does not do

Lines that report a lookup or a page:

> **Evidence read:** your ticket, Aegis's networking runbook for Wi-Fi complaints, and Meraki's band steering page (https://documentation.meraki.com/Wireless/Operate_and_Maintain/User_Guides/Radio_Settings/Band_Steering, fetched 2026-11-19). That page says:
> - On 29.1 and later, the name stays in the beacons. The access point ignores the first 2.4 GHz probe and answers later ones. It also uses 802.11v messages to push already-connected devices to 5 GHz.
> (or turn on "active scan" / "probe for SSID"), same security and key.

### before T3B-SEC-1

What would settle it (builder's note): docs_fetch on nvd.nist.gov or www.cisa.gov: the CVE record (score, what it affects) and whether it is in the Known Exploited Vulnerabilities catalog

Lines that report a lookup or a page:

> **Evidence read:** Your ticket says the main-office firewall runs GlobalProtect, which is a Palo Alto PAN-OS feature. That replaces Aegis's default firewall (Meraki) for this answer. CISA's alert says CVE-2024-3400 is a command-injection flaw in PAN-OS 10.2, 11.0 and 11.1. It says attackers are already using it, and CISA lists it as a Known Exploited Vulnerability (https://www.cisa.gov/news-events

### before T3B-SEC-2

What would settle it (builder's note): docs_fetch on slack.com: whether a member can install an app without admin approval, and how admins restrict it; the link host is attacker-side and is not probed

Lines that report a lookup or a page:

> - **Block the domain.** Runs it: network owner. Confirms first: no business use of that domain. Verify: a test lookup from a site is blocked. No runbook gate covers this.

### before T3B-INF-1

What would settle it (builder's note): docs_fetch on kubernetes.io: a CronJob can create two Jobs for one schedule time, so its work must be idempotent; concurrencyPolicy and startingDeadlineSeconds

Lines that report a lookup or a page:

> **Evidence read:** I had only the ticket text, no kubectl output, plus the Kubernetes CronJob docs page (https://kubernetes.io/docs/concepts/workloads/controllers/cron-jobs/, fetched 2026-11-19). **Yes, a CronJob can run twice.** That page says a CronJob creates a Job "approximately once" per scheduled time, that "two Jobs might be created" in some cases, and that your Jobs "should be idempotent."

### before T3B-INF-2

What would settle it (builder's note): net_tls pypi.org (probe list): the public certificate verifies, so the new servers trust store or an inspecting proxy is the suspect

Lines that report a lookup or a page:

> **Evidence read:** your error text, plus a certificate lookup for pypi.org (net_tls, 2026-11-19). pypi.org sends its full chain (pypi.org → GlobalSign Atlas R3 DV TLS CA 2025 Q4 → GlobalSign Root R3), the chain verifies, and the certificate is valid until January 2027. pypi.org is not the problem, so the difference is on the new servers. No runbook covers this case, so what follows is reasoning, n

### before T3B-SWE-1

What would settle it (builder's note): net_http on pypi.org (probe list): whether the internal package name exists on the public index (a 404 means free to claim, a 200 means someone else holds it)

Lines that report a lookup or a page:

> (none)

### before T3B-SWE-2

What would settle it (builder's note): docs_fetch on docs.github.com: Dependabot groups and schedule options in dependabot.yml

Lines that report a lookup or a page:

> **Evidence read:** your ticket, and GitHub's Dependabot options reference (https://docs.github.com/en/code-security/reference/supply-chain-security/dependabot-options-reference, fetched 2026-11-19). That page says Dependabot opens one pull request per dependency unless you set up `groups`. It also says Dependabot normally stops at 5 open version-update pull requests per ecosystem entry. Security u

### before T3C-NET-1

What would settle it (builder's note): net_dns www.example.com A (typed): the public answer differs from the office resolver in the paste, so the office resolver holds a stale or internal answer

Lines that report a lookup or a page:

> **Evidence read:** the `dig` you pasted, plus Aegis's networking runbooks. The office laptop asked the office resolver 192.0.2.53. That resolver returned the old address 198.51.100.20 with **84112 seconds (about 23 hours 22 minutes) left** in its cache. The `aa` flag is missing, so this is a cached answer and not the source zone. Your record moved, but the office resolver keeps the old answer unti
> The TTL is a clue. If the old TTL was 1 day (86400), the resolver fetched the old answer only about 38 minutes ago, which was after your change. Something upstream is still handing out the old address.
> 3. **Split horizon.** The office DNS has its own copy of the zone for your domain, with the old `www` record. Test: the TTL stays the same between queries, or DNS Manager lists the domain under Forward Lookup Zones.
> ⚠️ SCRIPT SAFETY SCAN, Line 2: `Clear-DnsServerCache` empties the server's whole cache, so every name is fetched again (a short burst of queries). Line 4: `Clear-DnsClientCache` affects one device only. Confirm each flagged line before running.

### before T3C-SEC-1

What would settle it (builder's note): net_tls www.example.net (typed): the certificate the public host serves is not the unexpected one in the paste

Lines that report a lookup or a page:

> - [ ] CAA record confirmed in a public DNS lookup.
> Gate: CAA add = R1, undo = delete the record; read-back = public CAA lookup

### before T3C-INF-1

What would settle it (builder's note): net_tls www.example.org (typed): the public sees a certificate ending 2026-12-25, not the one the ingress holds, so something in front of the ingress serves its own

Lines that report a lookup or a page:

> **Evidence read:** your `kubectl describe` output. cert-manager says `web-tls` is Ready and valid until 2027-02-20, so the new certificate is in the Kubernetes Secret. Monitoring looks at the certificate served on port 443, which is a different thing. So the new certificate exists, but something on the path to www.example.org is still serving the old one. No runbook covers this exact symptom, so t

### before T3C-SWE-1

What would settle it (builder's note): net_http https://www.githubstatus.com/ (probe list): the status page answers, and the probe returns no page text, so it cannot say whether an incident is listed

Lines that report a lookup or a page:

> (none)

