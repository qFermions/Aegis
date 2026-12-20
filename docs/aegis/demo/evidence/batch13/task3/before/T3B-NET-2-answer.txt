Mode: Engineer answer
## Engineer answer
**Evidence read:** your ticket, Aegis's networking runbook for Wi-Fi complaints, and Meraki's band steering page (https://documentation.meraki.com/Wireless/Operate_and_Maintain/User_Guides/Radio_Settings/Band_Steering, fetched 2026-11-19). That page says:
- On MR firmware before 29.1, access points with band steering on stop putting the network name (SSID) in their 2.4 GHz beacons. A 2.4 GHz-only device that only listens for beacons may never see the network.
- On 29.1 and later, the name stays in the beacons. The access point ignores the first 2.4 GHz probe and answers later ones. It also uses 802.11v messages to push already-connected devices to 5 GHz.
- Band steering, band selection and minimum bitrate are all set in the same place: Wireless → Configure → Radio Settings → RF profiles.

Nobody has read your dashboard or the scanners yet, so this is reasoning, not a reading of your network.

**Hypotheses:**
1. **The scanners are 2.4 GHz-only and the access points run firmware older than MR 29.1.** The scanners listen for the network name, and it is no longer there. Test: read the access points' firmware version, and check the scanner model's radio specification.
2. **The same edit also changed something else in the RF profile.** For example, the minimum bitrate went up, which locks out old 802.11b radios, or the SSID went to 5 GHz only. Test: read Organization → Change log for that day's RF profile entries.
3. **The access points are pushing the scanners off 2.4 GHz and the scanners cope badly** (29.1 or later). The scanners say they support 802.11v but drop when told to move. Test: read the scanner's event log in the dashboard for a disassociation after a steering attempt.

**Recommendation:** don't turn band steering off for the whole site; everything else is working. Go from lightest to heaviest:
```text
Rung 1 (touches 2 devices): in each scanner's Wi-Fi settings, enter the SSID by hand
        (or turn on "active scan" / "probe for SSID"), same security and key.
Rung 2 (if hypothesis 2): put back the earlier minimum bitrate or band selection
        that the change log shows.
Rung 3 (if rung 1 fails): new SSID "[SCANNER_SSID]", same VLAN and firewall rules
        as now, broadcast only on warehouse APs (AP tag),
        Band selection: Per SSID → 2.4 GHz + 5 GHz, Band steering UNCHECKED.
```

**Blast radius:**
- **Rung 1** affects only the two scanners. To undo it, put back their old Wi-Fi settings.
- **Rung 2** affects every access point that uses that RF profile. Save a screenshot of the profile before the change.
- **Rung 3** only adds something. To undo it, delete the SSID.
- **Stop if** another device class starts dropping, or the warehouse access points' client count falls.

**Verify:** both scanners show as connected in Wireless → Clients and scan a test item into the system.

**Ask next:** what model are the scanners, and what firmware do the access points run?

## Human-run and read-back
- **Set the SSID by hand on the two scanners.** Runs it: the warehouse device admin. Confirms first: each scanner's current Wi-Fi settings are written down. Verify: both scanners appear as connected in the client list. No runbook gate covers this.
- **Restore the earlier RF profile value (only if hypothesis 2 holds).** Runs it: the network owner, outside warehouse hours. Confirms first: the change log entry and a screenshot of the profile. Verify: the profile shows the old value and client counts hold. No runbook gate covers this.
- **Add a scanner-only SSID (only if rung 1 fails).** Runs it: the network owner. Confirms first: the same VLAN and rules as the current SSID, and the security lead's approval. Verify: the scanners join it and other clients stay where they are. No runbook gate covers this.

## Details
- **Why not turn band steering off:** it is set in an RF profile, so it is a site-wide change (R3 in Aegis's networking safe-changes table). It would undo the gain for every other device to fix two scanners.
- **Jira note:** Two warehouse scanners can't connect since band steering was turned on. Likely cause: 2.4 GHz-only legacy clients and band steering (firmware-dependent). Plan: scanner-side SSID config first, then an RF profile or change-log check, then a scanner-only SSID. Band steering stays on.

```aegis-desk
Gate: none
```
