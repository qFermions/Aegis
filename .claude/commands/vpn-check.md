---
description: Systematic VPN troubleshooting decision tree — Meraki site-to-site + client VPN — symptom → isolation → ranked causes → fix → escalation. Meraki dashboard first. Placeholders only.
disable-model-invocation: true
---

# /vpn-check

> **Execution boundary:** Read-only diagnostics remain available. Every state-changing line below is a non-executing preview unless an immediately adjacent `SAFETY GATE` names the target, effect, scope, reversibility, and exact confirmation. Unmarked mutations must move to a separate reviewed runbook before execution; do not click, paste, or run them from this command.

**Verdict:** Split it: **site-to-site (S2S)** vs **client VPN**. Then "tunnel down" vs "tunnel up but no traffic" — they have different causes. Context: the org is migrating `[@Aegion_WAN]` (P2P fiber) → Meraki MX-to-MX S2S; `[@Aegion_REMOTE_ACCESS]` still on the old link.

## Decision tree

### How wide first (before either branch)
Answer-format section 2, "How wide before why": the first step fixes the scope and reads the vendor's status together.
- **Who:** one person or everyone on the VPN? One site or every site? From one home network or from any?
- **What:** nothing reachable through the tunnel, or one named service only? A cloud service that is also down without the VPN is not a VPN ticket.
- **Vendor status:** https://status.meraki.net for the Meraki cloud, and the provider's own status page or outage line for `[@Aegion_ISP]` at each end (`docs/aegis/batch11/vendor-facts-microsoft.md` MB-33).
- **Lookup first** (answer-format section 10): the tech reads the status pages above; Aegis's lookups cannot. Nothing across the tunnel is reachable by a lookup; the client VPN server's public name, when the person typed it, gets a `net_dns` lookup before the answer (does it still point at the site's address). Meraki client VPN and Auto VPN behaviour is cited from documentation.meraki.com.
- **No vendor incident:** the network and name-resolution path come before any account-level cause. Uplinks, tunnel state and routes first, then `nslookup` across the tunnel on the name that fails ("reaches it by IP but not by name" is DNS); the user's account, group and MFA last.
- **Ask first** (answer-format section 2, rule d): a request to change the client VPN's routing mode, widen its allowed networks or open the inter-site firewall, with no failing address or error in the ticket, gets one question first: "Which address or service fails over the VPN, from where, and what does the error say?"
- **A smell of compromise** (rule a): client VPN sign-ins the person did not make, from a place or at a time they were not working, or a burst of failed sign-ins on one account. Name the escalation to the security lead or the security on-call (they need the account, the source addresses and times, and the client VPN event log entries); nobody calls it harmless before they have looked.

### Site-to-site (Meraki MX ↔ MX)
**Tunnel DOWN:**
1. **Both MX uplinks up?** Security & SD-WAN → Appliance status at `[SITE_A]` and `[SITE_B]`.
2. **VPN registry/peers** — Security & SD-WAN → Site-to-site VPN → both sites in the same topology (hub/spoke or mesh), enabled.
3. **Subnets advertised** — each site's local subnets toggled into the VPN; **no overlapping subnets** between sites (the #1 silent killer).
4. **Firewall** — S2S firewall rules / upstream firewall not blocking UDP 500/4500 (IPsec).

**Tunnel UP, no traffic:**
1. **Subnet overlap / missing route** — destination subnet actually advertised at the far end?
2. **MX firewall rules** — Security & SD-WAN → Firewall blocking the traffic.
3. **DNS over VPN** — reaching by IP but not name → DNS server reachable across the tunnel?

### Client VPN
1. **Auth** — wrong creds / account disabled / MFA (if RADIUS). Check Event log / Meraki client VPN auth.
2. **Connects, no internet** — **split vs full tunnel**: split = only org subnets route over VPN (expected); full = all traffic.
   > **PREVIEW ONLY [vpn-client-routing-mode]:** Changing split/full-tunnel routing changes client traffic paths and is not authorized here. Route the exact Meraki network, client-VPN profile, affected routes/users, pre-state, and rollback through a separately reviewed network change.
3. **Connects, can't reach internal** — subnet/route + MX firewall + DNS over VPN.
4. **Can't connect at all** — client VPN enabled on MX? shared secret correct? UDP 500/4500 reachable from the client's network?

<details>
<summary>Meraki dashboard paths — for reference</summary>

```text
Security & SD-WAN → Site-to-site VPN     # topology, peers, advertised subnets, status
Security & SD-WAN → Appliance status     # MX uplink up/down at each site
Security & SD-WAN → Firewall             # S2S + client-VPN rules
Security & SD-WAN → Client VPN           # client VPN enable, secret, RADIUS/auth
```
</details>

## ⚠️ Risk warning
- Changing advertised subnets or S2S topology can drop the inter-site tunnel for everyone — change one site at a time, verify, keep rollback. Coordinate cutover with `[@Aegion_NETPARTNER]`; route through independent plan review if irreversible.
- Don't "just restart" the MX during hours — it drops the site's internet + tunnel.

## ✅ Verification checklist
- [ ] S2S tunnel shows green/up between `[SITE_A]` and `[SITE_B]`
- [ ] Test traffic crosses (ping/SMB by IP **and** by name) both directions
- [ ] No overlapping subnets; correct subnets advertised
- [ ] Client VPN: auth succeeds + intended split/full-tunnel behavior

## 📝 Jira-ready note
> Resolved [date/time]. VPN issue: [S2S [SITE_A]↔[SITE_B] / client VPN]. Symptom: [tunnel down / up-no-traffic / auth]. Root cause: [uplink/subnet overlap/firewall/DNS/auth]. Fix: [action]. Verified bidirectional traffic. Time spent: [X] min.
