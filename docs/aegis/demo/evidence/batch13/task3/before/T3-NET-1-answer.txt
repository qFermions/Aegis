Mode: Engineer answer

**Short answer:** The site is serving a 90-day certificate issued by Cloudflare, not the one-year certificate the web team installed. Cloudflare sits in front of the site, so it is the certificate visitors and your monitor see. It expires **25 Dec 2026, 35 days from now**, which is why the monitor fired.

⚠️ I checked the literal name **www.example.org**, which is a reserved example domain. If that stands in for your real site, these results don't apply to it. Run the same check against the real name.

## Evidence (read-only check, 19 Nov 2026)
- DNS for www.example.org points to `104.20.26.136` and `172.66.157.237`, both Cloudflare addresses.
- Certificate served on `104.20.26.136:443`:
  - Name on it: `example.org`, also covering `*.example.org`
  - Issued by: **Cloudflare TLS Issuing ECC CA 3**, chaining up to SSL.com
  - Valid **26 Sep 2026 to 25 Dec 2026** (90 days); 35 days left. The chain checks out and uses TLS 1.3.
- I only checked one of the two addresses, from one location.

## Likely causes, most likely first
1. **The web team renewed the certificate on the origin server, but Cloudflare serves its own.** Visitors only ever see Cloudflare's certificate.
   *Test:* in the Cloudflare dashboard, open **SSL/TLS → Edge Certificates** and check the type (Universal or Advanced) and its renewal status. Then ask the web team for the fingerprint of the certificate they installed and compare it with the one served (`72:83:11:2E…4C:9E`).
2. **Nothing is wrong. Cloudflare renews its edge certificates automatically**, often only about 30 days before expiry, so a 40-day warning fires every cycle.
   *Test:* check again after ~25 Nov. A new "valid from" date means it renewed.
3. **The team meant the one-year certificate to be public-facing**, but it was never uploaded to Cloudflare as a custom certificate.
   *Test:* check whether **Edge Certificates** lists a "Custom" entry.

## Next steps
- Confirm which of the three it is before changing anything.
- If it's cause 1 or 2: change the monitor's warning to about 14 days for this host. Add a separate monitor for the origin certificate (the one-year one), and check that Cloudflare's SSL mode is **Full (strict)** so Cloudflare checks that certificate.
- If it's cause 3: the web team uploads the custom certificate in Cloudflare (an R1 change). Undo is deleting that custom certificate, and Cloudflare goes back to its own.

**Impact if nothing is done:** none, if Cloudflare renews automatically. If renewal is blocked (for example, a CAA DNS record that doesn't allow Cloudflare's certificate authorities), the site breaks for all visitors on 25 Dec.

## Human-run and read-back
- [ ] Web team: the type and renewal status shown in Cloudflare **Edge Certificates**.
- [ ] Web team: the fingerprint and expiry date of the certificate on the origin server.
- [ ] Check the second address (`172.66.157.237`) too, with `openssl s_client -connect www.example.org:443 -servername www.example.org`.
- [ ] After any change: read the served certificate again and confirm the expiry date and fingerprint you expected.

**Please tell me:** the site's real name if it isn't example.org, and whether it's meant to sit behind Cloudflare.
