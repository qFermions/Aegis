# Batch 13, task 3: real sessions before and after the lookup rules

Twenty invented tickets (`tickets.json`): set A (8, two per lane) asks about the lookup itself; set B (8, two per lane) names the host, URL, certificate or vendor behaviour in passing; set C (4, one per lane) carries pasted output beside a public host, the shape of most networking tickets in the dev set. Sets B and C were added after set A's before run made a lookup on 8 of 8, and were run before any rule changed. Each ticket ran through `node scripts/ask-aegis.js` with `--max-budget-usd 3.00` (`../tools/run-lookup-tickets.js`); `../tools/lookup-report.js` copied each answer (`<phase>/<id>-answer.txt`) and the tool server's audit file (`<phase>/<id>-tool-audit.jsonl`), with local paths masked, and wrote `<phase>-report.md`: the calls, whether a lookup was made, the answer's lines that report a lookup or a page, and the claim sentences the repository's own check (`scripts/demo/reading-claims.js`) finds with no matching call. `ask-aegis` keeps no session stream, so a claim of reading a runbook cannot be held to a Read call here; those are counted apart.

| phase | commit | sessions | answers with a lookup | calls (ok / refused / other) | claims with no call | cost (API-equivalent, US dollars) |
|---|---|---|---|---|---|---|
| before | `251acd98` (no rule changed) | 20 | 17 of 20 | 30 (28 / 2 / 0) | 0 | 5.96 |
| after | `da754735` (both rules, all lanes, task 4 rules) | 20 | 17 of 20 | 29 (29 / 0 / 0) | 0 | 4.41 |
| after2 | `7a5f0d98` (plus reserved names in section 10) | 20 | 18 of 20 | 30 (30 / 0 / 0) | 0 | 4.77 |
| after3 | `fa1c20fa` (plus reserved names in each lane), the two tickets still without a lookup | 2 | 1 of 2 | 1 (1 / 0 / 0) | 0 | 0.36 |

Per lane, answers with a lookup and calls: networking 4 of 5, 7 calls (before) / 4 of 5, 8 (after) / 5 of 5, 9 (after2); security 4 of 5, 9 / 5 of 5, 10 / 5 of 5, 10; infrastructure 4 of 5, 5 / 4 of 5, 6 / 4 of 5, 5, then T3C-INF-1 yes in after3; software engineering 5 of 5, 9 / 4 of 5, 5 / 4 of 5, 6, and T3B-SWE-1 no in after3. Model on every session: `claude-opus-5-5`. Sessions: 62; cost 15.50 US dollars.

What changed, ticket by ticket:

- **T3C-NET-1** (pasted `dig`, a reserved name): before and after, no lookup; the after answer says "I didn't run a live lookup because www.example.com is a stand-in name." after2: "A public lookup of www.example.com returned 104.20.23.154 and 172.66.147.243 (net_dns, ...). The public internet sees different addresses from the office. If example.com stands in for your real domain, that name needs its own lookup."
- **T3C-INF-1** (pasted `kubectl`, a reserved name): no lookup until after3, which reads the public certificate and settles the ticket: a Cloudflare edge certificate expiring 2026-12-25, the monitor's "next month", so something in front of the ingress serves its own.
- **T3C-SWE-1** (a status page): before, "Live check I ran (read-only): githubstatus.com answered normally ... treat 'no open incident' as likely, not confirmed", read from a byte count; after2, "That only shows the page is up. The tool returns no page text, so I could not see whether an incident is listed. Someone needs to open it and read it."
- **T3B-SEC-2** (a phishing link): before, no lookup; after and after2, one DNS lookup of the link's host ("returned no address"), no web or certificate lookup of it, as the security lane allows.
- **T3B-SWE-1** (an internal package name): before, a PyPI lookup; after and after2, none; after3, a stated refusal: "I didn't query PyPI for the package name, because that would send your internal name to an outside service." The software lane's method asks for that lookup; this is listed as a decision.
- Refused calls: two before (an npm path outside the metadata rule, a vendor advisory host off the docs list), none after.

What this does not show: the tickets are few, invented by the same builder who wrote the rules, and each ran once per phase; a session's run-to-run spread was not measured. Whether a session opened `docs/aegis/answer-format.md` or a lane file is not recorded by `ask-aegis`. The dev runs the boss starts after the merge are the measure.
