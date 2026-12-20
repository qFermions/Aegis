---
description: Systematic LAN/WAN troubleshooting decision tree for a Meraki MX/MS environment — symptom → isolation → ranked causes → fix → escalation. Meraki dashboard first. Placeholders only.
disable-model-invocation: true
---

# /lan-wan

> **Execution boundary:** Read-only diagnostics remain available. Every state-changing line below is a non-executing preview unless an immediately adjacent `SAFETY GATE` names the target, effect, scope, reversibility, and exact confirmation. Unmarked mutations must move to a separate reviewed runbook before execution; do not click, paste, or run them from this command.

**Verdict:** Isolate the blast radius first — **one user, one switch/area, or whole site (WAN)?** Meraki dashboard shows uplink + switch + client health in one place. WAN-down → it's the MX uplink or `[@Aegion_ISP]`, not the LAN.

## Decision tree

### 1. Scope (ask first)
- **One user** → cable/NIC/DHCP (client-side).
- **A group / one switch or area** → switch/VLAN.
- **Whole site, no internet** → WAN/MX uplink/ISP.
- **Which service** (answer-format section 2, "How wide before why"): one named service only, or everything on the internet too? One cloud service down for everyone while public websites open is not the LAN: read that vendor's own status page first (Microsoft 365 admin center → Health → Service health, or https://status.cloud.microsoft when the admin center does not load), and with no incident there, name resolution comes next.
- **Vendor status, read together with the scope:** the provider's own status page or outage line for `[@Aegion_ISP]`, and https://status.meraki.net for the Meraki cloud (it lists the dashboard, the API and the device families by region). Vendor facts: `docs/aegis/batch11/vendor-facts-microsoft.md` MB-30, MB-31, MB-33.
- **Lookup first** (answer-format section 10): the tech reads the status pages above; Aegis's lookups cannot. A public name or URL the person typed (the service that will not load) gets a `net_dns` or `net_http` lookup before the answer, to tell a service down for everyone from a path down at this site (the lookup table in `knowledge/networking/README.md`). Meraki behaviour is cited from documentation.meraki.com, Microsoft 365 from learn.microsoft.com.
- **No vendor incident:** the network path and name resolution come before any account-level cause. Link, address and gateway first (sections 2 to 4), then `nslookup` on the name that fails: an address that pings while its name does not resolve is DNS.
- **Ask first** (answer-format section 2, rule d): a request to open a port, add a firewall or content-filtering allow rule, or raise a traffic-shaping limit, with no blocked flow, error text or event log entry in the ticket, gets one question first: "What exactly fails, from which device to which address and port, and since when?" A rule change is only for a cause that answer and the MX event log show.
- **A smell of compromise** (rule a): an MX security event (an intrusion or malware alert), traffic from a host to destinations nobody expects, or a device on a switch port that nobody recognises. Name the escalation to the security lead or the security on-call (they need the device or address, the site, what was seen and when, and the event log entries); nobody calls it harmless before they have looked.

### 2. Single user down
1. **Physical** — cable seated? link light? try another port/cable.
2. **NIC** — disabled/driver? `ipconfig` shows a 169.254 (APIPA) → no DHCP.
3. **DHCP** — Meraki → Switch → client → got an IP? scope exhausted? wrong VLAN on the port?
4. **Port config** — Switch → Ports → `[SWITCH_NAME]` port → correct VLAN / not disabled / not err-disabled.

### 3. Group / one switch or area down
1. **Switch/AP offline** — Meraki → Switches → `[SWITCH_NAME]` status; PoE/power; uplink to MX.
2. **VLAN** — `[VLAN_ID]` misconfig / trunk dropped → Switch → VLAN settings + trunk allowed list.
3. **Loop/STP** — broadcast storm → check port counters / STP events.

### 4. Whole site / WAN down
1. **MX uplink** — Meraki → Appliance → Appliance status → uplink up? Security & SD-WAN → uplink. Down → check modem/handoff.
2. **ISP** — modem lights, then call `[@Aegion_ISP]` with the circuit ref. Confirm outage vs. on-prem.
3. **Failover** — secondary uplink/cellular present? did it fail over?
4. **DNS** — internet up but nothing resolves → upstream DNS / MX DNS settings.

### 5. "Network slow" (up but degraded)
1. **Bandwidth** — Appliance → Traffic analytics; one host saturating? (backup, large upload.)
2. **Client count / saturation**, **duplex mismatch** (port errors), **WAN latency/jitter** (uplink stats).

<details>
<summary>Meraki dashboard paths — for reference</summary>

```text
Security & SD-WAN → Appliance status     # MX uplink up/down, failover, latency/loss
Switching → Switches → [SWITCH_NAME]     # switch status, ports, PoE, VLANs
Network-wide → Clients → [CLIENT]        # per-client IP/VLAN/usage history
Security & SD-WAN → Traffic analytics    # top talkers / bandwidth hogs
```
</details>

## ⚠️ Risk warning
- VLAN/trunk or firewall-rule changes on the MX can cut a whole site — change one thing, verify, and have a rollback. Route risky cutovers through independent plan review / `[@Aegion_NETPARTNER]`.
- Don't reboot a core switch/MX during hours without warning.

## ✅ Verification checklist
- [ ] Affected scope back online (client IP/gateway/DNS/internet)
- [ ] Meraki shows switch/MX/uplink green
- [ ] No port errors / STP events recurring
- [ ] (WAN) uplink stable; ISP ticket # logged if their fault

## 📝 Jira-ready note
> Resolved [date/time]. LAN/WAN issue scope: [user/switch/site]. Root cause: [cable/DHCP/VLAN/MX uplink/ISP]. Fix: [action]. Verified via Meraki dashboard. [ISP case # / escalated to [@Aegion_NETPARTNER].] Time spent: [X] min.
