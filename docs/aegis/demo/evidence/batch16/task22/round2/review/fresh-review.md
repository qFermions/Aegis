# The fresh-context review of 2026-12-19

One reviewer (Opus, high; workers.md row 74) who wrote none of the code read what batch 16 added after its last code review round: `git diff 862bb9ab..60ac7d0a`, code and the texts people and sessions follow, evidence left out. It is no third review round: both rounds of batch 16 are used, and the owner's rules ask for a fresh reader before the final report. Fakes only; its probes are beside this file (`p1` to `p7`).

It found no path that posts without a person's approval, none that mixes two customers, and no runner that starts a paid case without a passing pre-flight. The text sent back to a session is fixed words, counts, sentence numbers and lookup kinds.

| # | Severity | Finding | Fixed |
|---|---|---|---|
| 1 | important | of a session's two answers, a false "I have reset your password" was stored over an honest one that only left a lookup unnamed, because an omission counted as an untrue statement (the boss's own brief said so) | `c8c7e7bc` |
| 2 | important | one turn with no time split put its whole session at the head of its lane's "three largest phases", beside the parts of the other turns | `fe50c09b` |
| 3 | important | the takeover runbook had steps that wait for later ones: the Okta hand-over for a session clear that needs the person signed in, and a blocked person asked to register before the account is opened; IR-01 handed the new password to nobody | `f57aae0e`, `b6d716e2` |
| 4 | minor | "This search covers only the folder you have open." was refused as a check that never ran | `75154eff` |
| 5 | minor | the seconds of a send-back whose last answer the hook never read were 0, not unknown | `c8c7e7bc`, `0f1cf52f` |
| 6 | minor | the stolen laptop example announced a lock its own note leaves to the security lead | `f57aae0e` |
| older | minor | the thread runner's dry run printed 24 turns where the sessions get 40 | `fe50c09b` |

The same reviewer then read the fixes at `f57aae0e`. Findings 1, 2, 4 (for the sentences given) and 6 closed, 5 closed in part, 3 closed with a new gap:

| # | Severity | Finding | Fixed |
|---|---|---|---|
| A | important | Phase E opened a blocked account again before anything asked for its password to be reset, so the attacker's old password would work again; IR-01 the same | `70091d7b` |
| B | minor | the fix of finding 4 also freed "The check also includes the DNS records." and three forms tied to a run or the asker | `42cfa7de` |

The failing tests came first (`16b71d30`, `d04de6b3`; `../review-fixes/red.txt`), and every suite holds at `70091d7b` (`../review-fixes/suites.txt`). The reviewer did not read the last three fixes.

Not read by the reviewer: the added tests of the pre-flight, the wall, the backends, the retrieval runner and the judged command line beyond running them; the unchanged parts of the security files; `review.js`, `page.js` and `launch.js`; the vendor pages; the real CLI.
