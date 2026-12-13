# Batch 15 claim check round 3: three gaps in lookupClaimProblems (R3-C1, R3-C2, R3-C3)

Branch `wip/b15-r3-claims`, cut from `wip/b15-boss` at `c73e28c9`. Paths are written `<repo>`, `<home>` and `<tmp>`.

## Hypothesis (written before the first edit, not rewritten after)

- Expected: R3-C1 closes by teaching the account-state words "you are (were, ...) locked out"; R3-C2 by a rule that only refuses more (a hedge after an account state does not cover it), narrower than round 2's proposal, since that proposal also reaches licences ("A licence is required for this.") and comma-less openers ("If your account is locked you need to call IT."); R3-C3 by two `HELD_BY` rows whose needs no lookup logs, plus care for t2-update-loop-2's bold "Done when:" line, which the line filter misses and which would otherwise newly fail.
- Verified means: per gap, the red run at its base fails only the new test, the green run passes every claims test, a named wrong implementation (a mutation on a scratch copy) fails the new test, and round 2's delta.js shows 0 recorded lines newly passing, with every newly failing line (recorded or demo) listed with its reason; at the head, `node --test src/*.test.js` and `npm run e2e` in apps/slack pass.
