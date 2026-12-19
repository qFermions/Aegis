Mode: Engineer answer
## Engineer answer
**Evidence read:** Your ticket says the main-office firewall runs GlobalProtect, which is a Palo Alto PAN-OS feature. That replaces Aegis's default firewall (Meraki) for this answer. CISA's alert says CVE-2024-3400 is a command-injection flaw in PAN-OS 10.2, 11.0 and 11.1. It says attackers are already using it, and CISA lists it as a Known Exploited Vulnerability (https://www.cisa.gov/news-events/alerts/2024/04/12/palo-alto-networks-releases-guidance-vulnerability-pan-os-cve-2024-3400, fetched 2026-11-19). Palo Alto's advisory page isn't on Aegis's lookup list, so the fixed versions, signature IDs and log check below come from memory and are **unconfirmed**. Check them against that advisory. Aegis's security runbook says a reachable box with a known-exploited flaw gets **patched now. Don't wait two weeks.**

This flaw has been public and widely exploited since April 2024. If your box is still on an affected version, it may already have been used.

**Hypotheses:**
1. **Not patched, exposed, not used yet.** Test: Dashboard → General Information → Software Version. Compare it with the advisory's fixed list (for example 10.2.9-h1, 11.0.4-h1, 11.1.2-h3 or later; unconfirmed).
2. **Not patched and already exploited.** Test: run the vendor's log check below on a tech support file. Any match makes this an incident.
3. **Already on a fixed version, and the email is old or fake.** Test: the same version read. Open the advisory from the vendor's own site, not from links in the email.

**Recommendation:** an emergency change now, outside the normal window.
1. Generate a tech support file (it keeps the logs as evidence) and export the running config.
2. If you can't upgrade today, block the attack with the vendor's Threat Prevention signatures (Threat IDs 95187, 95189, 95191; unconfirmed). Attach them in a Vulnerability Protection profile to the GlobalProtect interface. The other option is to turn off the GlobalProtect portal and gateway until you've patched, but remote staff lose VPN.
3. Upgrade to the fixed hotfix for your version line. On an HA pair, do the passive unit first.
4. If the log check matches, stop and treat it as an incident. The vendor's cleanup can mean a factory reset and changing every secret stored on the box.

```
# PAN-OS CLI, read-only (syntax unconfirmed: check against the advisory)
show system info | match sw-version
# Vendor indicator check, on an extracted tech support file:
grep pattern "failed to unmarshal session(.\+.\/" mp-log gpsvc.log*
```

**Blast radius:** The main-office firewall. The upgrade reboot cuts office internet and every GlobalProtect session for a few minutes; an HA pair shortens that. Rollback means booting the previous version, and only with the signatures in place. Never go back to an unprotected vulnerable version. Stop if the commit fails or the HA units don't match.

**Verify:** The software version shows the fixed release, and GlobalProtect users can connect again. The log check comes back clean, and the signatures show as active if you used them.

**Ask next:** Which PAN-OS version is running now, and can the GlobalProtect portal be reached from the internet?

## Human-run and read-back
- **Generate the tech support file and export the config.** Runs it: the firewall admin. Confirms first: nothing; this only reads. Verify: both files open and are dated today. No runbook gate covers this.
- **Turn on the stopgap signatures.** Runs it: the firewall admin. Confirms first: the content version that holds the Threat IDs is installed, and the network owner has said go. Verify: the profile is attached to the GlobalProtect interface and the IDs are set to block. No runbook gate covers this.
- **Upgrade PAN-OS to the fixed hotfix.** Runs it: the firewall admin, as an emergency change. Confirms first: the change approver's go, the backup and tech support file are saved, and users have been told about the outage. Verify: the software version shows the fixed release and GlobalProtect users connect. No runbook gate covers this.

## Details
- Step 2 (stopgap signatures): R2. Double-check: the admin reads the profile on the GlobalProtect interface.
- Step 3 (PAN-OS upgrade): R3, because it's a security control on a production firewall. Double-check: the admin reads the software version and GlobalProtect connects.
- Escalation: tell the security lead now. They need the model, version, whether GlobalProtect faces the internet, and the vendor's email (headers included).
- Jira note: "CVE-2024-3400 (PAN-OS GlobalProtect, known exploited). Main-office firewall. Emergency change raised instead of the [two-week] window. Version: [VERSION]. Indicator check: [RESULT]."

```aegis-desk
Gate: none
```
