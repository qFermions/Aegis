# Batch 16, security review round 2 (diff only, after round 1 at `25039410...ed505f2e`)

## Part 1: `ed505f2e..293eb306`, apps and scripts (the claim fixes C1 to C5 and the names fix)

Finder: a `/security-review` sub-task (Opus, high; workers.md row 41), read-only on `.claude/worktrees/b16-break` at `293eb306`; about 450 lines read (the 447-line diff of code and tests, charter.js in full, outbox.js 1 to 60, contract.js 40 to 110, answer.js 260 to 350). Probes it ran (read-only): `named()` true for a, 1 and " x ", false for U+200B, U+3164, U+00AD, U+E0041, U+FFA0 and U+115F; `userMessageProblems()` on 7 sentences.

**No finding above the bar.** Below it, for the record:
1. `scripts/demo/answer.js:331-334`, the `denied` exemption: "No problem your password was reset." (no comma) passes the done-claim check; "No worries, your password was reset." is caught. Not a regression (that form was not caught at all before this diff); sent to claims fix round 3 (workers.md row 42).
2. `apps/slack/src/charter.js:13`, the new `require('./outbox.js')`: no cycle (outbox.js requires only threads.js, which requires only Node built-ins); had `named` come back undefined, `autoPostAllowed` would throw, not allow.
3. `charter.js:40`, `decided_by` through `named()`: strictly tighter; the owner_allowed, date and exact-workspace checks unchanged.
4. `outbox.js:23-27` and `page.js:214-218`: only refuse invisible or blank names; the token and Host checks unchanged.
5. `contract.js:77-83`: the lookup-claim block now also runs on an account-state sentence; lookup sentences are checked as before; `ACCOUNT_STATE_CLAIM` has no `g` flag, so no `lastIndex` state carries over.
6. `claims.js:40-49, 61-68` and `answer.js:279-285`: patterns only added, none removed or narrowed.

Not checked by the finder: the test suites (not run); the review page's escaping and token handling (unchanged here, round 1); the new claims.js patterns beyond reading.

## Part 2: `c61f2ea7...e931b071`, apps and scripts (the wall fixes A2 to A5, B1, B2, B4)

Finder: a `/security-review` sub-task (Opus, high; workers.md row 44), read-only on `.claude/worktrees/b16-break` at `f9538193`, told the one known item (the wider fold also serves decisions that allow; code review round 2, H-CR2). Read: the full diff, `backends.js` 1 to 240 and 380 to 410, `paths.js` 1 to 141, `config.js` 1 to 146, `guides.js` 1 to 94, `retrieval/run.js` 70 to 160, `thread/run.js` 85 to 130, and every caller of `readDenyRules`, `excludedMemoryFiles`, `isolationArgs` and `foldCase`. Ran: paths 7 of 7, backends 20 of 20, git-wall 15 of 15, config 16 of 16, guides 5 of 5.

**No finding above the bar.** Per change, why it refuses no less than before:
1. `holdsRepo` and `denyListed`: the old loop moved into a function, the same skip; its weakening comes only from the fold (the known item).
2. B1 `inWorktree`: the folded compare keeps every pair the exact compare matched, and the part below the worktree keeps its spelling (NFC does not compose across `/`; final sigma treats `/` as a word end). The finder's check: 42 paths, 0 misses (`security-r2-part2/fold-prefix.js.txt`, rerun at `f9538193`: `security-r2-part2/fold-prefix-out.txt`, "pairs 42 mismatches 0").
3. B2: a new branch that only adds rules; its skip needs both forms inside a folder denied whole, matched exactly.
4. A5 NFC and NFD rule forms: only add rules; no canonical decomposition yields a character `ruleUnsafe` refuses.
5. B4: refuses, so a run fails closed.
6. A2, A3 `sameFile`: an added refusal after the path compares, which stay.
7. A4 `nlink > 1`: skips more pages; the real-path containment check is unchanged.
8. `foldCase` at every refusing caller refuses more.

Below the bar (confidence): `sameFile` on a volume with unstable inode numbers could refuse a good config or miss a link, the path compare still applies (2); a hard link made between `statSync` and `readFileSync` in the guide search (2); B2 builds its whole-folder list from the given repository path only, which can only deny more (1); the A5 forms skip a second `ruleUnsafe`, no mapping yields an unsafe character (1); B2 and B4 stop a run whose path holds an unsafe character (1); `retrieval/run.js:138` uses the wide fold for scoring only (1).

Not checked by the finder: whether the CLI matches deny rules by code points (B6b); Windows (`path.relative` folds case there, NTFS does not fold Unicode form); whether `company.js` stats the same path the lookups read.

## Part 3: `f9538193..7012e030`, apps and scripts (the fold fix, wall fix round 3, names fix round 3)

Finder: a `/security-review` sub-task (Opus, high; workers.md row 49), read-only on `.claude/worktrees/b16-break` at `7012e030`, told what is known (B6b; the names, wall and outbox items left as owner decisions). Read: the full non-test diff, `paths.js` 1 to 95, `backends.js` 80 to 232 and 400 to 410, `config.js` 28 to 178, `guides.js` 13 to 26 and 60 to 103, `outbox.js` 20 to 200, `thread/run.js` 90 to 125, `retrieval/run.js` 125 to 160, `app.js` 95 to 162, `review.js` 100 to 118, and every caller of the changed functions. Probes (read-only, invented names, saved under `security-r2-part3/`):
- the fold fix against the old folded compare on 273 path pairs (case twins, dotless i, NFC and NFD, a link, missing paths, `..`, the root, the data-volume spelling): "pairs 273 widened 0 narrowed 8" (`fold-subset-out.txt`);
- the real `loadConfig` and `guidesFor` with two invented customers: a plain config loads; a guides folder given under `/System/Volumes/Data` or `/.nofollow` as, or inside, the other's, the state folder and a guides folder inside each other through an alias, a `/.vol` spelling and an NFD name are each refused; a guides folder swapped for a link to the other's after load is refused at the search (`config-alias-out.txt`);
- the names check old against new on 40 strings: "widened 0" (`names-out.txt`);
- `readDenyRules()` on this Mac: 148 rules, the 8 alias rules among them (`deny-rules-out.txt`);
- the paths, backends, git-wall, exam-wall, thread run, retrieval run, config, outbox, charter and review suites: 152 of 152 (`suites-out.txt`).

**No finding above the bar.** Per change, why it refuses no less than before:
1. `insideOnDisk` allows a pair only when it is spelled alike (which the old fold joins too) or the old fold joins it and the device and inode agree; so `holdsRepo` skips less, `outsideReads` counts fewer reads inside, `insideAny` allows fewer places, and retrieval's scoring gains an AND.
2. `idsUp` and the identity compares add OR conditions to refusals and can only refuse; a null identity leaves the path compare in place; `guidesId` is measured at load, never read from the config file.
3. The guide search's identity check adds a throw before the walk; `app.js` 129 catches it and goes on with no guides.
4. `formsDiffer` adds a throw that no caller catches to go on with fewer rules (`isolationArgs`, `sutArgs`, `replay.js` 132, `judged-eval.js` 167, `thread/run.js` 118).
5. The macOS alias rules only add rules.
6. `nameProblem` is strictly tighter than the old `named()`; `markPostUnclear` throws on anything but a label, and both callers pass the exact label and keep the lock first.

Below the bar (confidence): a future caller passing a person's name to `markPostUnclear` would throw, the lock still kept (1); a spelling that both `idsUp` walks miss would fall back to the path compares, none found (2); hard-linked folders could match an ancestor by inode, still inside the old fold (1); an NFD name in a listed worktree, the home folder or a temp root stops every session, a denial of service and owner decision 24 (1); the guide search's error names the customer id in that customer's own IT note (1).

Not checked by the finder: whether the real CLI honours the alias rules (B6b); customers loaded through a company folder; Windows and Linux; `guides.test.js`, `session.test.js`, `launch.test.js` and the e2e (run at each merge instead: `breaker-r3/*/merge/suites.txt`).

## Part 4: `7012e030..c2b02fa4`, apps and scripts (claims fix round 3, wall fix round 4)

Finder: a `/security-review` sub-task (Opus, high; workers.md row 56), read-only on `.claude/worktrees/b16-break` at `c2b02fa4`, told what is known (B6b, decision 26, the fail-closed names, the claims word lists' limit and the known false refusals). Read: the full non-test diff (529 lines) and part of `config.test.js`'s; `claims.js` 1 to 36 and 80 to 261, `contract.js` 30 to 64 and 84 to 140, `answer.js` 255 to 420, `backends.js` 130 to 262, `config.js` 50 to 70 and 136 to 186, `guides.js` 1 to 114, `lookups.js` 1 to 45, `app.js` 115 to 150; parts 1 to 3 of this record, REVIEW.md at `16bc70f6`, the round 3 and 4 claims probes. It compared the old and the new code side by side, each a `git archive` in its scratch folder (`records/security-r2-part4/`, masked):
- the saved corpus through round 1's `delta.js` (496 answers in 248 files): newly passed 0 in every section; newly refused 1 and 3 lines, the known "Jamf still holds" K6 line (`delta-out.txt`);
- every round 3 and round 4 claims breaker input, old against new, through `replyChecks`, `lookupClaimProblems`, `userMessageProblems` and `NOT_FOUND`: "76 inputs; 32 changed; 0 where new refuses less" (`breaker-inputs-out.txt`);
- 3,657 generated sentences under five logs: new refuses less on 2, both hand-built cases aimed at a suspected spot, and more on 1,526 (`fuzz-out.txt`);
- `readDenyRules` with the same invented arguments: old 160 rules, new 166, none missing; with a simulated volumes folder only the link to `/` is denied (`rules-out.txt`);
- the claims, contract, config, guides, identity, lookups, app, answer, backends, git-wall and exam-wall suites at `c2b02fa4`: 204 of 204 (`suites-out.txt`).

**No finding above the bar.** Per change, why it refuses no less than before:
1. The adverb runs in the account-state patterns and the sign-in branch only match more; an earlier match leaves a hedge less room.
2. PRODUCT_REPORT, NOUN_READ, ACTOR, STAFF_READER and NAMED_ACTOR only add alternatives; a reader found removes exemptions and adds needs (one exception below the bar, item 1).
3. The joined lines, apostrophe forms, "it" read as the account, questions that state a fact and `formsOf`: the sentence as written is always one of the forms, and missing reads are added up across all of them.
4. `NOT_FOUND` passes a sentence only when the old pattern did too and `ofRecord` agrees, so fewer pass.
5. The lookup check also runs on an account state in any form, and joined lines get a second pass: only more checks.
6. The request wording controls nothing.
7. Each new done-claim pattern matches more than the old, and the only way out, a plan word before the match, was before the old match too.
8. The done participles match more; "Nothing had been changed before but your password has been reset now." is still refused.
9. The no-word exemption is stricter.
10. Markup removal reads the unmarked text only (item 2 below the bar).
11. F1 only adds rules; a name no rule can hold fails closed (known).
12. F2 (i) refuses all the old check refused and more; no caller catches it to go on with fewer rules.
13. F3 adds refusals before the old read (`readOwn` opens with O_NOFOLLOW and reads through that handle); `lookups.js` passes the refusal up and `app.js` makes it a problem on the draft; the identities are measured at load as bigint `dev:ino` on both sides, never read from the config file.

Below the bar (confidence): in a comma-less "If" or "Once" opener a "could not check" phrase can cover a claim after it, which the same sentence without the opener already passed (owner decision 14) (2); removing markup can make a plan word ("on`ce` we reset your password."), whose plain form already passed (1); on a volume with inode 0 the directory file is always refused, a denial of service (1).

Not checked by the finder: whether the real CLI applies the new rules (B6b); Linux and Windows; `session.test.js`, `launch.test.js` and the e2e (run at each merge: `breaker-r4/*/merge/suites.txt`). Its note that the devices file is read again at each lookup is wrong: `company.js` `loadCompany` reads `devices.json` once and `fakeMdm` keeps it in memory, as breaker round 5 found too (row 29); a customer not from a company folder has no devices file.

## Part 5: `c2b02fa4..e2085db1`, apps and scripts (outbox fix round 4 and its soft-wrap follow-up, the claims follow-up, the wall follow-up; the last part)

Finder: a `/security-review` sub-task (Opus, high; workers.md row 59), read-only, on two `git archive` exports in its scratch folder (`c2b02fa4` and `e2085db1`); the worktree unchanged. Read: the full non-test diff (about 500 lines); `outbox.js` whole, `review.js` 40 to 150, `app.js` 140 to 175, `page.js` 85 to 125, `contract.js` 36 to 140, `claims.js` 122 to 150 and 205 to 274, `answer.js` 291 to 307 and 340 to 400, `guides.js` 24 and 85 to 100; every caller of `lockPost`, `lockFile`, `markPostUnclear`, `clearPost`, `formsOf` and `sentencesOf`; parts 1 to 4 of this record, REVIEW.md at `16bc70f6`. Ran (outputs in `records/security-r2-part5/`):
- every round 3 and round 4 claims breaker input, old against new: "76 inputs; 4 changed; 0 where new refuses less", the 4 newly refused (`breaker-inputs-out.txt`);
- the generated sentences: "18302 sentences; new refuses less on 0; new refuses more on 15" (`fuzz-out.txt`);
- the saved corpus through round 1's `delta.js`: newly passed 0 and newly refused 0 in every section (`delta-out.txt`);
- `NOT_FOUND` old against new on generated sentences with long objects: "200028 sentences; new exempts and old did not: 0; old exempted and new does not: 12" (`notfound-subset-out.txt`);
- a throwaway outbox with invented names: ids that leave the folder refused before any lock file is named; the lock, name and display behaviour of each round 4 fix; `review show` with every hostile field: 68 rows, none wider than 79 columns, none with a raw control, every column-0 row the code's own (`outbox-probe-out.txt`);
- the outbox, review, charter, claims, contract and config suites on the export: 152 of 155, the 3 failures from the export (`@slack/bolt` and a document not in it) (`suites-out.txt`).

**No finding above the bar.** Per change, why it refuses no less: `NOT_FOUND` with `{0,201}` exempts a subset of what the old pattern exempted; the clause test, `readOnly` and the "so" clause only narrow an added term; the `seen` Set does what `includes` did; the backtick forms only add forms and sentences, tested with `.some` for refusals and `.every` for `readOnly`; the person checks in `who()`, `ours()` and `change()` only add refusals; the person-change lock refuses what the old existence check refused, and a dangling link too; `heldByChange` only reads and `clearPost` adds one refusal; the display changes show more, never less; `nameOf` and `typedName` add a refusal or change wording; `company.json`'s identity only adds files the guide search skips.

Below the bar (confidence): a `review clear` racing a person's change when the lock was removed by hand (2), which breaker round 5 widened to two clears and a post (row 16, owner decision 28); a terminal that draws a character wider than 2 columns (2); `review list` can cut a `<U+XXXX>` marker in half (1); other spaces in a name print as one plain space, inside quotes (1).

Not checked by the finder: the full suites and the e2e in the worktree (run at the merges: `breaker-r4/outbox-fix/softwrap/merge/suites.txt`, 931 of 931); two processes racing on a lock, for real; real terminals; Linux and Windows; whether the CLI applies the deny rules (B6b). Its probes reach `readOnly` and the "so" clause only through the breaker inputs of rounds 3 and 4, so breaker round 5's rows 1 and 3, which the clause term passes, were not among them: the comparison shows the new code refuses no less than the old, not that the new term is complete.
