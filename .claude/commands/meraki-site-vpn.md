---
description: Configure and verify a Meraki MX-to-MX site-to-site VPN — topology, advertised subnets, no-overlap, firewall, verification. Supports the [@Aegion_WAN]→S2S migration. Dashboard first. Placeholders only.
disable-model-invocation: true
---

# /meraki-site-vpn

> **Execution boundary:** Read-only diagnostics remain available. Every state-changing line below is a non-executing preview unless an immediately adjacent `SAFETY GATE` names the target, effect, scope, reversibility, and exact confirmation. Unmarked mutations must move to a separate reviewed runbook before execution; do not click, paste, or run them from this command.

**Verdict:** Meraki Auto VPN makes MX-to-MX simple: set each site's role (hub/spoke or mesh), advertise the right local subnets, and **never overlap subnets** between sites. This is the target state for the `[@Aegion_WAN]` → site-to-site migration (`[@Aegion_REMOTE_ACCESS]` still on the old link → migrate it). For *troubleshooting* an existing tunnel, use `/vpn-check`.

## What to check first
- Both MX appliances online with healthy uplinks (Security & SD-WAN → Appliance status) at `[SITE_A]` and `[SITE_B]`.
- Plan subnets so they **don't overlap** (e.g., Site A 10.1.0.0/24, Site B 10.2.0.0/24).
- **Vendor page first** (answer-format section 10, rule 2): how Auto VPN treats hub and spoke roles, advertised subnets and its ports is cited from documentation.meraki.com before the plan rests on it; no lookup reads the tunnel itself.
- **Least privilege across the tunnel** (answer-format section 2, rule b): advertise only the subnets that need each other, and plan the inter-site firewall as the named flows the sites use (which hosts, which ports) rather than leaving the default allow. The network owner approves that list, named in the ticket; a temporary flow for a migration gets an end date there.

## Step-by-step (dashboard first)

> **PREVIEW ONLY [meraki-vpn-configuration]:** The state-changing path below is not authorized by this reference. Move the intended action to a separate reviewed runbook with resolved target, effect, scope, reversibility/checkpoint, and an action-specific exact confirmation.
1. **Per site:** Security & SD-WAN → **Site-to-site VPN** → set **Type**: Hub (mesh) or Spoke. For two sites, mesh/hub-and-spoke both work.
2. **Advertise subnets:** in the same page → **Local networks** → toggle **VPN: On** for the subnets each site should share. Leave guest/IoT subnets **off** unless intended.
3. **NAT traversal / uplink:** leave Auto unless behind a strict upstream firewall (then Manual + port-forward UDP 500/4500).
4. **Firewall:** Security & SD-WAN → **Site-to-site VPN firewall** → allow the intended inter-site traffic (default allow; tighten per policy).
5. **Migration cutover:** stand up the S2S tunnel alongside `[@Aegion_WAN]`, verify traffic crosses, then decommission the old P2P link. Migrate `[@Aegion_REMOTE_ACCESS]` last. Coordinate with `[@Aegion_NETPARTNER]`.

**Every change carries its class and its double-check (answer-format section 2).** This is a migration, so the plan written under Details lists each change with its risk class and its double-check. No step here has a gate (the PREVIEW ONLY marker above), so each one says "no gate here, a separate reviewed change" and names a proof a person can see with their own eyes. Steps 1 to 4 change a whole site's routing or firewall: R3 each, a security control whose change reaches every device at the site. Their proof is the Site-to-site VPN page showing the peer reachable both ways, and a test from a client that crosses by IP and by name. Step 5, the cutover and giving up `[@Aegion_WAN]`, is R3 and the hardest to walk back: its proof is the same test with the old link out of the path, before the old link is given up. One site at a time, with the rollback written first. No connector reads the Meraki configuration, so there is no read-back command to name.

<details>
<summary>Verification commands — for reference (run from a client)</summary>

```powershell
Test-NetConnection -ComputerName [SITE_B_HOST] -Port 445   # reach a far-site host across the tunnel (SMB)
ping [SITE_B_GATEWAY]                                       # basic reachability to the far subnet gateway
nslookup [SITE_B_HOST]                                      # confirm DNS resolves across the tunnel
```
</details>

## ⚠️ Risk warning
- Toggling subnets or changing topology can drop the tunnel for **both** sites — change one site, verify, keep a rollback. Irreversible/cutover steps → route through independent plan review and schedule with `[@Aegion_NETPARTNER]`.
- Overlapping subnets will make the tunnel "up" but traffic fails — the most common Auto VPN mistake.

## ✅ Verification checklist
- [ ] Site-to-site VPN page shows the peer **reachable/green** both ways
- [ ] Correct subnets advertised; **no overlap**
- [ ] Test traffic crosses by **IP and by name** in both directions
- [ ] Old `[@Aegion_WAN]` link only decommissioned after S2S verified
- [ ] `[@Aegion_REMOTE_ACCESS]` migration tracked

## 📝 Jira-ready note
> Resolved [date/time]. Configured/verified Meraki S2S VPN `[SITE_A]`↔`[SITE_B]` (Auto VPN, subnets advertised, no overlap). Bidirectional traffic confirmed by IP + name. [Migration: old P2P pending decommission / [@Aegion_REMOTE_ACCESS] pending.] Coordinated with [@Aegion_NETPARTNER]. Time spent: [X] min.
