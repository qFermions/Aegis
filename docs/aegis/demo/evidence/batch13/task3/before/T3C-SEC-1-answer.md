Mode: Incident answer
Assumed setup: a public website on a domain your team runs, with a DNS host and a usual certificate authority (CA) (no company profile given). Tell me what your company runs for a better answer.

**Is it live?** Probably not on your main site, but I can't confirm that for your real domain. `example.net` is a reserved placeholder name. If you swapped it in for your real domain, my check below tells you nothing about your site. Here is what the public `example.net` returned today (2026-11-19):
- `example.net` and `www.example.net` both serve a different certificate. The issuer is Cloudflare TLS Issuing ECC CA 3, it's valid from Sep 26 to Dec 25 2026, and its SHA-256 starts `07:0A:21`. It is not the Example Trust one.
- The domain has no CAA record (a DNS record that limits which CAs may issue for it).

A transparency log only shows that a certificate was issued. Whoever holds it can still use it somewhere else.

**Severity:** Medium until someone explains it. High if you find a DNS or registrar change nobody made.

**Containment (your domain owner or security lead decides):**
1. Ask your website host, CDN, email and marketing vendors, and any service set up on your domain whether they ordered it. Vendors often order certificates for you.
2. Check your DNS provider's audit log for new `_acme-challenge` TXT records or CNAME records since about Nov 17. Check your registrar's sign-in history too.
3. If nobody ordered it, report it to Example Trust's problem-reporting contact and ask for revocation. CAs must respond within 24 hours. Ask them how the domain was validated.
4. Add CAA records that allow only your usual CA. This is a single, reversible change.

**Evidence to keep:** the transparency log entry (serial number, issuer, names, dates, log time 2026-11-18 21:40 UTC), the monitoring alert, DNS and registrar logs, and the CA's reply.

**Escalate to security** if a vendor doesn't claim it or the logs show a change nobody made. Hand over the evidence above.

**Comms:** nothing to staff or customers yet.

**Timeline:** issued and logged 2026-11-18 21:40 UTC. Flagged and first checked 2026-11-19.

## Human-run and read-back
- [ ] Check your real domain the same way: browser padlock → certificate → issuer, on both names.
- [ ] Vendor answers recorded.
- [ ] DNS and registrar logs reviewed.
- [ ] Revocation confirmed in the CA's reply or with an online revocation (OCSP) check.
- [ ] CAA record confirmed in a public DNS lookup.

```aegis-desk
Read-only now: nslookup -type=CAA [@Aegion_DOMAIN]
Gate: CAA add = R1, undo = delete the record; read-back = public CAA lookup
Gate: revocation request = owner's typed go after vendors answer
```
