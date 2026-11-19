Mode: Engineer answer
Assumed setup: the office resolver at 192.0.2.53 is a Windows Server DNS on a domain controller (hybrid Active Directory), behind a Meraki MX (no company profile given). Tell me what your company runs for a better answer.

## Engineer answer
**Evidence read:** the `dig` you pasted, plus Aegis's networking runbooks. The office laptop asked the office resolver 192.0.2.53. That resolver returned the old address 198.51.100.20 with **84112 seconds (about 23 hours 22 minutes) left** in its cache. The `aa` flag is missing, so this is a cached answer and not the source zone. Your record moved, but the office resolver keeps the old answer until that timer runs out. Home users ask a different resolver that has no old copy. No public lookup was made: example.com is a stand-in name, so it would not show your real record.

The TTL is a clue. If the old TTL was 1 day (86400), the resolver fetched the old answer only about 38 minutes ago, which was after your change. Something upstream is still handing out the old address.

**Hypotheses:**
1. **The office resolver, or the server it forwards to, cached the old answer.** If the old TTL was longer than a day, it simply hasn't expired yet. Test: query 192.0.2.53 twice, a minute apart. If the TTL drops, it's a cache.
2. **A source that still gives the old answer.** One of the domain's name servers is still the old host's, or the office DNS has a conditional forwarder that points at the old host. Test: ask each authoritative name server directly with `+norecurse`. If any one answers .20, that's the cause.
3. **Split horizon.** The office DNS has its own copy of the zone for your domain, with the old `www` record. Test: the TTL stays the same between queries, or DNS Manager lists the domain under Forward Lookup Zones.

**Recommendation:** run the tests below. If #1 is the cause, clear that one name from the office resolver's cache in DNS Manager → View → Advanced → Cached Lookups → `.(root)` → com → example → delete `www`. If your resolver forwards to the ISP, the cache sits there and you can't clear it: wait it out.

```bash
dig www.example.com A @192.0.2.53          # repeat after 60s: does TTL drop?
dig NS example.com @1.1.1.1 +short         # the live delegation
dig www.example.com A @<each-NS> +norecurse # any NS still answering .20?
```

**Blast radius:** clearing one cached name affects only that name. The server fetches it again on the next query. There is nothing to roll back. Stop if the authoritative servers still return .20, because clearing the cache won't help until that source is fixed. Laptops keep their own cache for the rest of the old TTL, so clear it on affected machines too.

**Verify:** `dig www.example.com A` from an office laptop shows the new address and the server 192.0.2.53, and the browser loads the new site.

**Ask next:** what TTL did the old record have before the move, and does 192.0.2.53 forward to anything?

## Human-run and read-back
- **Clear `www.example.com` from the office DNS cache.** Runs it: the office DNS/AD admin. Confirms first: the authoritative name servers all return the new address. Verify: the resolver returns the new address with a fresh TTL. No runbook gate covers this.
- **Clear the local DNS cache on affected laptops.** Runs it: the tech or the user, on each device. Confirms first: the office resolver already returns the new address. Verify: the laptop gets the new address. This is the runbook's local cache-flush (preview only).

## Details
⚠️ SCRIPT SAFETY SCAN, Line 2: `Clear-DnsServerCache` empties the server's whole cache, so every name is fetched again (a short burst of queries). Line 4: `Clear-DnsClientCache` affects one device only. Confirm each flagged line before running.

<details><summary>PowerShell, for reference only</summary>

```powershell
# On the DNS server: lists forwarders, to see where the old answer may come from
Get-DnsServerForwarder
# Empties the whole server cache. Use it only if deleting the single cached node in the GUI is not possible.
Clear-DnsServerCache
# On a Windows laptop: empties that one device's DNS cache
Clear-DnsClientCache
# Read-back: shows which address the laptop now gets
Resolve-DnsName www.example.com -Type A
```
On a Mac: `sudo dscacheutil -flushcache; sudo killall -HUP mDNSResponder`.
</details>

**Next migration:** one full old TTL before the move, lower the record's TTL to 300.

**Jira note:** Office resolver 192.0.2.53 serves the cached old A record (TTL left 84112s). Split test planned: resolver vs authoritative. Fix: clear the cached name, then the laptops' caches. Verify: the office `dig` returns the new IP.

```aegis-desk
Gate: none
Gate: net-safe-dns-cache-flush-windows
Change record: R1, read-back Resolve-DnsName shows the current answer
Read-back: Resolve-DnsName shows the current answer.
```
