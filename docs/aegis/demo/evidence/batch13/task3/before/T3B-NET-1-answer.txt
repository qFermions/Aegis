Mode: Engineer answer
Assumed setup: Windows PCs and a Cisco Meraki MX firewall at each office, with the sites linked over a WAN that is moving to Meraki site-to-site VPN (no company profile given). Tell me what your company runs for a better answer.

## Engineer answer
**Evidence read:** the ticket says the error started after lunch, only at the branch, on one site. A certificate lookup for www.example.net from the public internet returned a valid chain (net_tls, 2026-11-19). It covers `example.net` and `*.example.net`, expires 25 Dec 2026 (36 days left), was issued by Cloudflare TLS Issuing ECC CA 3 and was served from 104.20.21.8. The portal's own certificate looks fine, so the branch is probably being sent to something else.

**Hypotheses:**
1. **Branch name lookups point somewhere else.** This could be a branch DNS server, an old internal record for the portal, or a DNS change made with this week's VPN cutover. *Test:* on a branch PC, run `nslookup www.example.net`, then `nslookup www.example.net 1.1.1.1`. If the first answer isn't the public address the second one gives, this is the cause.
2. **Something at the branch is decrypting web traffic.** This could be a content filter, a guest or captive network, an ISP device, or something unknown. *Test:* click "Not secure" → certificate and read "Issued by". If it names a security product your company owns, the PC is missing that product's root certificate. If nobody recognises the issuer, treat it as possible interception (see Ask next).
3. **Branch PCs have the wrong time.** This happens if they sync their clock from a branch server that has drifted. *Test:* the error code under "Advanced" says `ERR_CERT_DATE_INVALID`, or the PC clock is wrong.

Start with the error code under "Advanced". It decides between these: `COMMON_NAME_INVALID` points to 1, `AUTHORITY_INVALID` to 2, `DATE_INVALID` to 3.

**Recommendation:** don't change anything yet. Find what changed at the branch around lunch. In Meraki, check Organization → Change log, and for the branch network Network-wide → Event log. Then run on one branch PC:

```
nslookup www.example.net
nslookup www.example.net 1.1.1.1
curl.exe -v https://www.example.net 2>&1 | findstr /i "issuer subject expire"
```

**Blast radius:** these are only reads. Tell staff not to click past the warning or sign in to the portal from the branch until this is solved. Stop if the issuer is unknown, or if name lookups for your other sites also come back with strange addresses.

**Verify:** a branch PC gets the same address and the same "Cloudflare TLS Issuing ECC CA 3" issuer as head office, and the page loads with no warning.

**Ask next:** what does "Issued by" say on a branch PC? If nobody can account for that issuer, it's a security problem, not a network one. Escalate it to the security lead and give them the issuer, the certificate's serial number, the branch, the time it started and the `nslookup` output.

## Human-run and read-back
- No change is advised yet, so nothing is run and nothing is read back.

## Details
- No runbook covers branch-only certificate errors. These steps follow Aegis's networking checklist for certificate errors (`knowledge/networking/decision-trees.md`, section B), so they're reasoning, not a known fix.
- What I gave is reasoning, not a reading of your network. Paste the error code, the issuer and the `nslookup` output, and I'll narrow it to one cause.
- Jira note: "Branch staff see a certificate warning on the customer portal since midday; head office is fine. The portal's public certificate is valid until 25 Dec 2026. Checking branch DNS, the issuer seen at the branch, and Meraki changes since midday. Staff told not to click past the warning."

```aegis-desk
Gate: none
```
