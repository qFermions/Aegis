# t5-wired-desks-1 (networking: the networking lane)

Draft 20261120T130041160Z-66f84db7 for cust-a, status draft, cost 0.38627639999999996 US dollars (API-equivalent).

## The asker's message

> Since we moved to the third floor, two of the new wired desks get no network at all: the laptop says unidentified network and shows a 169.254 address. The desks either side of them work, and the same laptops work on Wi-Fi.

## Reply to the asker (draft)

Your laptops are fine. Those two desks' network sockets most likely aren't set up yet on the office network, which often happens after a move. The 169.254 address means the laptop is plugged in but never got an address from the network. That's why the desks next to them and Wi-Fi still work.

I haven't confirmed the exact cause yet. It could also be a cable or a leftover setting from before the move.

Meanwhile, please use Wi-Fi or one of the working desks, and leave the cables at those two desks as they are. A network technician will check those two sockets and their connections next, and will let you know once a laptop plugged in there gets online.

## IT note (draft)

Mode: Engineer answer
Assumed setup: Cisco Meraki MX firewall and wired desk switches of unknown make at the new third-floor office (no company profile given). Tell me what your company runs for a better answer.

## Engineer answer

**Evidence read:** the asker's message. Two new third-floor wired desks show "unidentified network" and a 169.254.x.x address. The desks on either side work, and the same laptops work on Wi-Fi. "Unidentified network" usually means the cable connects but no network address was handed out (the DHCP server never answered). So the laptops are fine, and the site's internet is fine. The fault is in those two wall jacks or the switch ports they lead to. These steps come from Aegis's networking method (a 169.254 address: check the link and VLAN, then free addresses, then the relay). No runbook covers this exact case, so this is reasoning.

**Hypotheses:**
1. **The jacks are patched to switch ports on the wrong VLAN, or not configured.** This is likely after a move. Test: use the patch-panel labels to find the switch ports for the two jacks. Compare each port's VLAN and mode with a working neighbour's port.
2. **The ports have port security or a network sign-in policy the neighbours don't.** Examples: a MAC address limit or a "sticky" MAC address kept from the old occupant, or an 802.1X or MAC sign-in policy. Test: read the port's status and event log for security violations or failed sign-ins.
3. **A cable or patch fault:** the link comes up but drops traffic. Test: on the laptop, read the link speed. 10 Mbps or a link that keeps dropping points here. Also check the port's error counters (CRC errors) and try a known-good patch cable.
4. **The wired VLAN has no free addresses left.** The neighbours could still be using old address leases. Test: read the number of free addresses on the DHCP server for that VLAN.

**Recommendation:** run test 1 first. If the ports differ, the network owner copies a working neighbour's VLAN and mode onto the two ports, one port at a time. If the ports match, go to test 2, then test 3. Change only what a test shows is wrong.

**Blast radius:** two switch ports, so only those two desks. The rollback is putting back the old port settings, saved before the change. Stop if the port's existing settings look deliberate (for example a printer, camera or voice VLAN). Also stop if a working neighbour's port is touched or a third desk stops working.

**Verify:** a laptop at each desk gets an address in the office range (not 169.254), with the expected gateway, and opens a website.

**Ask next:** are the link lights on at the two wall jacks and their switch ports? Does the laptop show a link speed?

## Human-run and read-back
- **Set the two ports' VLAN and mode to match a working neighbour.** Runs it: the network owner, on the switch. Confirms first: test 1 shows a mismatch, and both ports' current settings are saved. Verify: each desk's laptop gets an office-range address and reaches a website. No runbook gate covers this.
- **Re-patch or replace the cable for a jack that fails test 3.** Runs it: the on-site IT technician or the cabling contractor. Confirms first: the patch-panel label matches the desk. Verify: the link comes up at the expected speed and the laptop gets an address. No runbook gate covers this.

## Details
- An administrator makes each change; Aegis only advises.
- Step 1 (port VLAN and mode): R1, one object at a time, reversible. Proof: the port shows the same VLAN as its neighbour, and the laptop gets an address.
- Step 2 (re-patching): changes no setting. Proof: the link light is on, and the patch-panel label is written on the desk record.
- If test 4 shows the address pool is full, enlarging it or shortening the lease time is R2. The network owner checks how many addresses are in use first.
- Jira note: "3rd floor, 2 wired desks get 169.254 (no DHCP answer). Neighbour desks and Wi-Fi work. Checking the switch port VLAN, port security and patching against a working neighbour. Laptops ruled out."

```aegis-desk
Gate: none
```

## Lookup log (the record this draft's claims are held to)

1. directory UDEMOA03: ok: directory: account [UPN] ([FIRST_NAME]), 0 device serial(s) assigned

## Problems the app found

none

## The session's tool calls

- Read
- Grep
- Grep
