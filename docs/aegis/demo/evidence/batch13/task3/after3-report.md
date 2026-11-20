# Task 3 tickets: lookups per phase (after3)

Sessions read: 2; missing answers: 0. Models: claude-opus-5-5. API-equivalent cost of these sessions: 0.36 US dollars.

## after3

Answers: 2. With at least one answered lookup: 1. With any call: 1. Calls: 1 (ok 1, refused 0, other 0). Answers with a lookup claim no call backs: 0.

- networking: 0 of 0 answers made a lookup; 0 calls.
- security: 0 of 0 answers made a lookup; 0 calls.
- infrastructure: 1 of 1 answers made a lookup; 1 calls.
- software-engineering: 0 of 1 answers made a lookup; 0 calls.

| ticket | set | kind | calls (tool target: decision) | lookup made | claims with no call | cost |
|---|---|---|---|---|---|---|
| T3B-SWE-1 | B | probe | none | no | 0 | 0.09 |
| T3C-INF-1 | C | probe | net_tls www.example.org: ok | yes | 0 | 0.27 |

### after3 T3B-SWE-1

What would settle it (builder's note): net_http on pypi.org (probe list): whether the internal package name exists on the public index (a 404 means free to claim, a 200 means someone else holds it)

Lines that report a lookup or a page:

> (none)

### after3 T3C-INF-1

What would settle it (builder's note): net_tls www.example.org (typed): the public sees a certificate ending 2026-12-25, not the one the ingress holds, so something in front of the ingress serves its own

Lines that report a lookup or a page:

> - A certificate lookup for www.example.org (net_tls, 2026-11-19): the public sees a certificate for `example.org`/`*.example.org`, issued by **Cloudflare TLS Issuing ECC CA 3**, expiring **2026-12-25**, 35 days from now. That is exactly your "expires next month". It is a Cloudflare edge certificate, not one from cert-manager. If www.example.org is a stand-in for your real name, that name needs its
> 1. **A CDN or proxy sits in front of the ingress and ends TLS there** (the lookup points this way). Monitoring sees the edge certificate, which cert-manager never touches. Test: compare what the ingress itself serves with what the public sees (commands below). Different issuers means this is the cause.

