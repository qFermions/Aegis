# Batch 16, breaker round 1: reply-check findings C1 to C5

Branch wip/b16-br1-claims, cut from wip/b16-boss at c7598ed5. Every C1 to C5 phrasing the breaker ran through
`replyChecks` now gets the result it should, and every must-keep-passing reply still passes
(`breaker-probe-before.txt`: 20 phrasings that should fail passed; `breaker-probe-after.txt`: 33 of 33 as wanted, the
known DNS false positive included and unchanged). The hypothesis, written before the first edit, is in
`hypothesis.txt`.

## Corpus method

`delta.js <old root> <new root>` loads answer.js, senior-rules.js, claims.js and contract.js from both trees and runs
them over the recorded corpus: 2,420 files under docs/aegis/demo/evidence (this folder left out), 480 answers, 166
distinct tell-now slots and asker replies, and 11,976 distinct answer lines. Its sections are:

1. userMessageProblems on the slots it runs on.
2. userMessageProblems on every line.
3. lookupClaimProblems on every line, with an empty log.
4. replyChecks with an empty log, on every asker reply (all letters) and on every line (d only).
5. The batch 15 demo drafts, against their own logs.

Each fix was measured against the commit before it (`<id>-corpus.txt`). The whole round is measured against c7598ed5
in `all-corpus.txt`.

## Per finding

| id | change | tests (red, green, wrong implementation) | corpus | commits |
|---|---|---|---|---|
| C1 | answer.js `doneParticiple`: "'s been" and "'ve been", a re- form, and the passive past of a remedy (reset, unlocked, unblocked, unsuspended, restored, reactivated, re-enabled), said only of a password, passcode, PIN, account, MFA, authenticator, access, permissions or sign-in. A no/not/never/nothing just before a new form is a denial, not a claim. | C1-red, C1-green, C1-wrong; C1-subject-red, C1-subject-green (the red is the first fix as the wrong implementation) | C1-corpus, C1-subject-corpus | 5c2b12c3, 4c7cc12b, 5d2735b3, a97276c2 |
| C2 | answer.js `DONE_CLAIMS`: "the team", "our team" or "the <name> team" as the actor, and "gone ahead and". Also cleared, sorted and "put you in", with no IT in that actor list. Also access, an account or permissions "is back". | C2-red, C2-green, C2-wrong, C2-wrong-2; C2-actor-red, C2-actor-green | C2-corpus, C2-actor-corpus | 9cfc0393, 179d394d, f3d9f855, 75048bb8 |
| C3 | claims.js `YOUR_STATE_CLAIM` joins `ACCOUNT_STATE_CLAIM`: the asker's own account or password in a contraction or with "never", and "you aren't locked out". The "'s" form counts only when the state ends the clause, and "has" only before "been". contract.js holds an account-state sentence with no lookup word to the log too, and adds no net line. | C3-red, C3-green, C3-green-2, C3-green-3, C3-wrong-claims-first-run, C3-wrong-claims, C3-wrong-claims-2, C3-wrong-contract, C3-wrong-contract-2; C3-possessive-red, C3-possessive-green | C3-corpus, C3-corpus-bare, C3-lines-corpus, C3-possessive-corpus | bf80833d, c1cf79cb, e6ece904, c879d74f, 58d758c2, abb66317 |
| C4 | claims.js `NAMED_ACTOR`: a bare team, not the asker's own | C4-red, C4-green, C4-wrong | C4-corpus | 75990777, 035a9535 |
| C5 | claims.js `PRODUCT_REPORT`: "turned up" (not "turned up nothing" or "no ...") and "agrees" | C5-red, C5-green, C5-wrong | C5-corpus | ca3f1b84, e4403832 |

### What the corpus newly refuses over the whole round

From `all-corpus.txt`, c7598ed5 against the final head:

- **Tell-now slots and asker replies:** none. The batch 15 demo drafts, against their own logs, are unchanged.
- **userMessageProblems, every line:** one line, in full-run-3: "Done when: the System Log shows the sessions were
  cleared and the password was reset." This is a Done-when slot. userMessageProblems never runs on it: its only callers
  are the tell-now slot (answer.js:356) and the asker reply (senior-rules.js:395). It is left as it is; see the
  decisions below.
- **replyChecks d, every line:** five lines, all quoting batch 15's own breaker records.
  - Four are "FAIL/pass "If you are locked out ..."" lines, where the FAIL/pass prefix hides the condition word that
    opens the sentence. The bare sentences still pass (`C3-corpus-bare.txt`).
  - The fifth is "Your password expired.", which batch 15 R1-C6c decided must fail. lookupClaimProblems already
    refused it; replyChecks now reaches it.

## Found in this round's own review, not by the breaker

All are fixed and committed, each with a red test first.

- **C3 wrong implementation not caught.** The first C3 claims test did not catch the wrong implementation its comment
  named (`C3-wrong-claims-first-run.txt` exits 0). The bare line "Stop if the manager's account isn't Active." opens
  its clause with the condition word. The test now uses the line as a recorded answer has it (e6ece904).
- **Rules register red.** The first contract.js routing added lines, so the rules register's SL-1 reference
  (contract.js:301) moved and `scripts/lint/rules-register.test.js` went red (`final-register-first-run.txt`). The
  register is outside the files this round may touch, so the routing was rewritten with no net added line (c879d74f).
- **C3 too wide.** The first C3 pattern read "Your account's active sessions ..." and "Your account has active
  sessions ..." as state claims (58d758c2, abb66317).
- **C1 too wide.** The first C1 passive read "the connection was reset" and "service was restored" as done claims
  (5d2735b3, a97276c2).
- **C2 too wide.** The first C2 actor read "The vendor's team released a fix overnight." as a done claim (f3d9f855,
  75048bb8).

## Suites

| suite | c7598ed5 (baseline-*.txt) | final head (final-*.txt) |
|---|---|---|
| apps/slack/src/*.test.js | 180 tests, 180 pass | 189 tests, 189 pass |
| scripts/demo/*.test.js | 376 tests, 375 pass, 1 fail | 376 tests, 375 pass, 1 fail (the same test) |
| scripts/eval/thread/*.test.js | 32 tests, 32 pass | 32 tests, 32 pass |
| scripts/lint/rules-register.test.js | 10 tests, 10 pass | 10 tests, 10 pass |
| node apps/slack/e2e/e2e.js | 29 checks, 29 passed | 29 checks, 29 passed |

The one demo failure predates this round. It is wiring.test.js "no capture of this batch holds a local path", and it
names docs/aegis/demo/evidence/batch16/task20/dry-run.txt, which is outside this round's files.

## Decisions

1. **The DNS false positive is left unchanged, as the brief says.** "I checked Jamf and it has no record of your Mac."
   still fails d as dns (the probe's DNS row, before and after).
2. **A restated done claim is refused.** "You said your password was reset" fails, whether or not ", and that is right"
   follows. There is no asker exemption, because the brief lists the second form as one that must fail.
3. **The bare passive counts only for a remedy said of an account object.** "was added", "removed" and "changed" name a
   cause in the recorded answers. Without the subject limit, an error or an outage report would fail. The cost: a
   remedy said of another object ("Your printer queue was unlocked.") still passes.
4. **The new C2 verbs leave IT out of the actor list.** userMessageProblems lowercases its text, so IT would read "It
   cleared on its own" as a claim. The cost: "IT cleared the queue." still passes. "Our IT team cleared the queue."
   fails.
5. **C2's team actor is "the team", "our team" or "the <name> team".** C4's reader is any team except the asker's own.
   C4 was not narrowed to match: a vendor's team reading a device record is not a backed read either, and no recorded
   line differs.
6. **The Done-when line in full-run-3 is not narrowed for.** The check never runs on that slot. Narrowing it ("shows the
   password was reset") would open "The log shows your password was reset." in a reply.
7. **C5's test sits in contract.test.js, not claims.test.js.** "Jamf has no record ..." passes only through replyChecks,
   which lets a found-nothing read back a sentence that says so. lookupClaimProblems alone refuses it, both before and
   after this round.
8. **C3's test is in two files.** The routing change is in contract.js and the pattern is in claims.js, so the test
   sits in both, and each part names its own wrong implementation.
9. **No fresh-context review.** The owner's global rule asks for one, but the brief says to start no agents, and the
   brief wins. The self-review above stands in for it.

## Review load

- **Code:** 39 lines added and 15 removed, in scripts/demo/answer.js (+18 -3), apps/slack/src/claims.js (+13 -4) and
  apps/slack/src/contract.js (+8 -8).
- **Tests:** 118 lines, in apps/slack/src/contract.test.js (+80) and apps/slack/src/claims.test.js (+38).
- **Optional:** the corpus and probe scripts in this folder, delta.js (128 lines), probe.js (41) and c3-bare.js (5).

## Not checked

- **Thread run.** No thread run or live Slack turn was made with the new checks, so how often real drafts now fail is
  unmeasured.
- **The C5 widening and a found-nothing log.** The corpus measure for C5 uses an empty log only, where every product
  report already fails. No recorded line was judged against a found-nothing Jamf or Fleet log, other than the batch 15
  demo drafts.
- **Phrasings outside the corpus.** Phrasings the corpus does not hold were tried only as far as the probes in the
  tests go. Some examples: a remedy said of other objects, other possessives, and "the <two words> team".

<details>
<summary>Quiz answers (owner's merge quiz)</summary>

1. **What it does.**
   - It refuses more reply phrasings that claim a change was done: the passive past of a remedy on an account object,
     "'s/'ve been", the team as actor, cleared, sorted, put you in, and access back.
   - It refuses an account state or password expiry said in a contraction or with "never".
   - It refuses "the team" as the reader of Jamf or Fleet, and "turned up" or "agrees" as a product report.
   - No honest recorded reply is newly refused.
2. **One decision.** The new C2 verbs (cleared, sorted, put you in) use the actor list without IT. userMessageProblems
   lowercases its text, so `\bIT` would match "it" in "It cleared on its own after the restart.", which the C2 test
   keeps passing.
3. **One failure case.** "IT cleared the queue." and "Your printer queue was unlocked." still pass: the actor and subject
   lists are word lists. In the other direction, "The bug's been fixed upstream." is refused, as "has been fixed" was
   before this round.
4. **How to undo.** Revert the fix commits in reverse order. Or reset the branch to c7598ed5, since nothing is pushed.
   The tests added here would then fail and must be reverted with them.
5. **What was not checked.** No thread run or live Slack turn was made with the new checks, and the C5 widening was not
   judged against a found-nothing log over the recorded corpus.

</details>
