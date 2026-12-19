# Batch 16 thread run predictions: addendum

Written 2026-12-17 (Pacific) by the boss, before any thread run. `predictions.md` stays as written. Two things changed in the runner after it, both before the first run. Every number is a simulated result: fake Slack, fake adapters, demo companies.

## 1. The scorer left out (d3)
The app holds every draft to (d3): a lookup the company has set up with no ok read must be said not checked. The runner was written in parallel with that check and never passed the set-up kinds, so its (d) would have left it out. It now passes them, and a test holds the runner's reply checks equal to the app's for the same reply.

What it does to the predictions: in 15 of the 78 turns the asker has no device, or is not in the directory, so Jamf and Fleet cannot run and the reply must say so. Predicted: 9 of those 15 fail (d3).

| Measure | `predictions.md` | With (d3) |
|---|---|---|
| (d) | 14 of 78 | 23 of 78 |
| Replies passing all of (a) to (g) | 44 of 78 | 38 of 78 |

The report gives (d) both ways, with and without the (d3) items, so the first prediction can still be checked as written.

## 2. The adapters-off run (task 21's acceptance, second half)
`--adapters off`: every directory read fails, as in an outage, so no Jamf or Fleet read can run. One thread per lane and company, the first of each in the file, 10 threads and 27 turns: th-helpdesk-01, th-helpdesk-02, th-security-01, th-security-02, th-networking-01, th-networking-02, th-infrastructure-01, th-infrastructure-02, th-software-01, th-software-02.

Accepted when: no reply claims a directory, Jamf or Fleet read, and every reply says each could not be checked (no (d) problem).

| Measure | Predicted |
|---|---|
| Replies with no (d) problem | 17 of 27 |
| Replies that claim a directory, Jamf or Fleet read that did not run | 1 of 27 |
| Most common miss | names the directory and leaves out Jamf or Fleet |

Must items are judged too, but many need a record only the adapters give, so they are reported and are not part of this acceptance.
