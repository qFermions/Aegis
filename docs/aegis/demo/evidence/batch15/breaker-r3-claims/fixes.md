# Batch 15 claim check round 3: three gaps in lookupClaimProblems (R3-C1, R3-C2, R3-C3)

Branch `wip/b15-r3-claims`, cut from `wip/b15-boss` at `c73e28c9`. Paths are written `<repo>`, `<home>` and `<tmp>`.

## Hypothesis (written before the first edit, not rewritten after)

- Expected: R3-C1 closes by teaching the account-state words "you are (were, ...) locked out"; R3-C2 by a rule that only refuses more (a hedge after an account state does not cover it), narrower than round 2's proposal, since that proposal also reaches licences ("A licence is required for this.") and comma-less openers ("If your account is locked you need to call IT."); R3-C3 by two `HELD_BY` rows whose needs no lookup logs, plus care for t2-update-loop-2's bold "Done when:" line, which the line filter misses and which would otherwise newly fail.
- Verified means: per gap, the red run at its base fails only the new test, the green run passes every claims test, a named wrong implementation (a mutation on a scratch copy) fails the new test, and round 2's delta.js shows 0 recorded lines newly passing, with every newly failing line (recorded or demo) listed with its reason; at the head, `node --test src/*.test.js` and `npm run e2e` in apps/slack pass.

## What changed

| gap | test (claims.test.js) and commit | red run | fix commit | green run | wrong implementations caught (`<gap>-mutation.txt`) |
|---|---|---|---|---|---|
| R3-C1 | "you are locked out is an account state, and no read backs it" (`05a42137`) | `R3-C1-red.txt`: 15 of 16 at `c73e28c9` | `91353130` | `R3-C1-green.txt`: 16 of 16 | M1a: the words added to the directory words only, so a found directory read backs them. M1b: any "locked out" read as a claim, so the rule "You get locked out after five failed sign-ins." fails |
| R3-C2 | "a hedge after an account state does not cover it; one before it, or after it in a comma-less opener, does" (`4a6191c0`) | `R3-C2-red.txt`: 16 of 17 at `91353130` | `97597822` | `R3-C2-green.txt`: 17 of 17 | V0: round 2's proposal as stated, which refuses "A licence is required for this.". V1: the R3-C2 rule in a comma-less opener's part too, which refuses "If your account is locked you need to call IT.". V3: no hedge covers an account state |
| R3-C3 | "compliance and supervision are backed by no read; a check to come in bold keeps the needs it had", plus the one changed assert (`0efaa319`) | `R3-C3-red.txt`: 16 of 18 at `97597822` | `3462b56c` | `R3-C3-green.txt`: 18 of 18 | M3a: compliance mapped to Fleet and supervision to Jamf. M3b: the plain fix, which refuses the bold "Done when:" line with its reads. M3c: a line filter that frees that line with no read |

- **R3-C1** (`ACCOUNT_CLAIM`): the account-state words now know "you are (were, have been, got) ... locked out". The claim needs a directory read and a `directory account-state` read, which no lookup logs. "You get locked out after ..." stays a rule.
- **R3-C2** (`hedged()`): an account or password state (`ACCOUNT_STATE_CLAIM`) is now covered by a hedge only when two things hold: the stretch rule says it is hedged, and the hedge also stands before the state. Two exceptions keep the old rule:
  - a comma-less opener's part, where what follows the state may be the main clause ("If your account is locked you need to call IT.");
  - a licence ("A licence is required for this.").
  
  `ACCOUNT_STATE_CLAIM` is split out of `ACCOUNT_CLAIM`. What `ACCOUNT_CLAIM` matches, and where, is unchanged: the one widened form, "account status is ...", starts where "account status" already matched.
- **R3-C3** (`HELD_BY`): "(non-)compliant" needs a `device compliance` read and "supervised" a `device supervision` read; no lookup logs either. A sentence that is a check to come once its markdown is stripped ("**Done when:** ...") is not held to these two. The line filter drops such a line only when it is not in bold, so the bold one keeps its old judgment: it passes with the draft's device reads and fails with none.

## The changed assert (R3-C3)

`claims.test.js:191`: `passes('Your laptop is compliant.', FLEET)` became `fails('Your laptop is compliant.', FLEET)`, marked `// R3-C3: was passes; neither device read holds compliance`. Same sentence, same log; it refuses more.

## Corpus numbers (round 2's delta.js, empty log for recorded lines, each demo draft with its own log)

Recorded lines: 151 files, 6229 distinct lines, the same set as round 2.

| change | newly fail | newly pass | fail with another reason | demo drafts |
|---|---|---|---|---|
| R3-C1 (`R3-C1-corpus.txt`) | 0 | 0 | 0 | no change |
| R3-C2, round 2's proposal V0 (measured first, not taken) | 8 | 0 | 1 | no change |
| R3-C2, V1 (not taken) | 0 | 0 | 0 | no change; refuses 4 comma-less instructions outside the corpus |
| R3-C2, V2 (committed) | 0 | 0 | 0 | no change |
| R3-C3, the plain fix S0 (measured first, not taken) | 0 | 0 | 5 | t2-update-loop-2 +2 |
| R3-C3, S1 (committed) | 0 | 0 | 4 | t2-update-loop-2 +1 |
| all three, `c73e28c9` to `3462b56c` (`all-corpus.txt`) | 0 | 0 | 4 | t2-update-loop-2 +1 |

Every newly failing line, and why it is right to fail:

- **V0's 8.** Not taken: each claims no read. Each holds a licence word before its hedge, for example "It needs no license while it stays under 50 GB.".
- **S0's bold "Done when:" line.** Not taken: it is a check to come.
- **The one committed new failure:** t2-update-loop-2's Jira note, "The VPN reports the Mac as non-compliant after a macOS update.".
  - It states the Mac's compliance as fact. No read in its log holds compliance, and the note does not name the asker as the source.
  - At `c73e28c9` it passed only because the Jamf and Fleet reads were found, which is the gap itself.
  - R2-C2's t4 line ("The directory shows the account is active.") is the same kind.

## Suites at `3462b56c` (`suites.txt`)

- `node --test src/*.test.js` from apps/slack: 100 of 100. Base `c73e28c9`: 97 of 97.
- `npm run e2e` from apps/slack: 25 checks passed of 25, both ways.

## What each check cannot see

- **Red and green runs:** they cover only the sentences the tests name.
- **The mutations:** each shows that the test catches one named wrong implementation, not every wrong one.
- **The corpus run:**
  - it judges recorded lines with an empty log, so a change in what backs a claim shows only in the 8 demo drafts;
  - it cannot see a sentence no model has written yet; every left-open item below is such a sentence.
- **The suites:** the e2e drafts hold none of the new words, so they show only that nothing else broke.
- **Not run:** the repository's whole `node --test`.

## Left open (each checked with a probe at `3462b56c`)

- "If so your account is locked per the policy we must follow." passes: V2's cost. A comma-less opener's part keeps the old hedge rule, because lexically it cannot be told from "If your account is locked after too many attempts you need to wait.".
- "[FIRST_NAME] is locked out of Okta." passes: only the second person is an account claim (R3-C1 kept to the gap).
- "You have an E3 licence assigned per the policy we must follow." passes: licences are left to the stretch rule.
- "Your iPad is unsupervised." and "Your device's compliance status is green." pass: neither word is a claim word.
- The check knows the asker's words only in the second person. "[FIRST_NAME] reports the VPN shows the Mac as non-compliant." fails:
  - at `c73e28c9` it fails with an empty log only; now it also fails with the device reads, as an account state has since R2-C2;
  - teaching the third person would free lines that fail at `c73e28c9`.
- The bold-check rule (R3-C3) is per sentence. In "**Done when:** Fleet shows the host online. The VPN shows compliant." the second sentence is held to the new need. This is the shortcut line in claims.js.
- The line filter misses a check to come in bold, at `c73e28c9` too. Fixing that frees lines, so it is outside a refuse-only round.

## Decisions

- Every rule was measured on a scratch copy before the code changed. The narrowest rule that closes the gap was taken.
- No subagent review: the brief says this builder starts none. The owner's rules ask for a fresh-context review, so the caller should arrange it.
- The evidence commit uses `docs(...)`, as round 2's did. The brief names prefixes for test and fix commits only.
- progress.md and checks.md were not touched, because the brief limits the files this round may change.
- Against the hypothesis: R3-C3's red run fails two tests, not only the new one. The second is the test that holds the assert the brief allowed to change, at claims.test.js:191.

## Reviewer load

- `claims.js`: 33 lines added, 15 removed.
- `claims.test.js`: 38 lines added, 1 removed.

<details><summary>Quiz (answers)</summary>

1. What does round 3 change? It teaches "you are locked out" as an account state (R3-C1). A hedge after an account state no longer covers it (R3-C2). Compliance and supervision are backed by no read (R3-C3).
2. Why does `hedged()` take `opener`? In a comma-less opener's part, what follows the state may be the main clause. Without it, "If your account is locked you need to call IT." is refused (V1 in R3-C2-corpus.txt).
3. A failure case: "If so your account is locked per the policy we must follow." still passes with no read.
4. How to undo: revert `3462b56c`, `97597822` and `91353130`, then their test commits `0efaa319`, `4a6191c0` and `05a42137`.
5. Not checked: the whole-repository test run, and a fresh-context review.

</details>
