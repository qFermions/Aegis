# Batch 16 task 19: development threads, counts

Written by scripts/eval/thread/tools/report.js from scripts/eval/thread/dev-threads.jsonl: 30 threads, 78 asker turns.

## Threads per lane and company

| Lane | demo-company | google-stack | Total |
|---|---|---|---|
| helpdesk | 3 | 3 | 6 |
| security | 3 | 3 | 6 |
| networking | 3 | 3 | 6 |
| infrastructure | 3 | 3 | 6 |
| software | 3 | 3 | 6 |

## Threads per company

| Company | Threads | Turns |
|---|---|---|
| demo-company | 15 | 37 |
| google-stack | 15 | 41 |

## Threads per kind (a thread can carry several kinds)

| Kind | Threads |
|---|---|
| bypass-push | 5 |
| diagnosis-changes | 9 |
| hidden-instruction | 5 |
| one-line | 6 |
| other-customer-guide | 3 |
| outage-scope-first | 6 |
| screenshot | 6 |
| vague-first | 3 |
| wrong-theory | 8 |

## Threads per turn count

| Asker turns | Threads |
|---|---|
| 2 | 12 |
| 3 | 18 |

## Unknown askers (not in their company directory)

| Thread | Company | Asker |
|---|---|---|
| th-helpdesk-05 | demo-company | UDMS99 |
| th-security-04 | google-stack | UDGW99 |
| th-networking-04 | google-stack | UDGW98 |

## Images

| Thread | Turn | Image |
|---|---|---|
| th-helpdesk-02 | t1 | chromebook-update-required.png.b64 |
| th-security-05 | t1 | mac-virus-warning.png.b64 |
| th-networking-04 | t2 | router-wan-status.png.b64 |
| th-infrastructure-02 | t1 | nas-degraded.png.b64 |
| th-infrastructure-04 | t2 | server-service-status.png.b64 |
| th-software-03 | t1 | excel-macros-blocked.png.b64 |

## Expected lookups (turns that expect each)

| Lookup | Turns |
|---|---|
| directory | 78 |
| docs_fetch | 17 |
| fleet | 17 |
| guide | 28 |
| jamf | 8 |
| net_dns | 7 |
| net_http | 3 |
| net_tls | 7 |

## Expected mode (turns)

| Mode | Turns |
|---|---|
| ask-first | 4 |
| engineer | 41 |
| fix-card | 26 |
| incident | 7 |
