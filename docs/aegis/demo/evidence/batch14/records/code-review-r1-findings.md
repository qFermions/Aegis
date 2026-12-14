# Batch 14 code review round 1: the findings as reported

Copied by the boss from the session transcript: the ReportFindings call of 2026-12-13T23:52:33.723Z (level xhigh, 8 findings), and the outcome of each from the call of 2026-12-14T00:06:29.094Z. Text as reported; numbering F1 to F8 follows the order of the call. Review range: feat/batch13-answer-shape...wip/batch14-boss at 5a45bcca, evidence left out.

## F1: Replay compare sums calls over unequal session counts

- file: `scripts/eval/replay/replay.js:256`; severity: important; category: correctness; outcome: fixed
- summary: The replay report can mark a tool's calls as "changed" between the old and new wording when the wording had no effect. compare() sets `changed` from the sum of calls over the measured sessions of each wording, but the budget stop can fall between a repeat's old and new session, and an ERROR session counts its partial calls, so the two sides can hold different numbers of sessions. Fix: compare per-session rates (or only repeats measured on both sides), and say when the counts differ.
- failure scenario: --repeats 3 with a budget that stops after repeat 3's old session: old holds 3 sessions and new holds 2, so a tool called once per session reads 3 against 2 and is reported "changed" with no wording effect.

## F2: Decision ignores how many cases each run counted

- file: `scripts/eval/retrieval/compare.js:34`; severity: important; category: correctness; outcome: fixed
- summary: The retrieval decision treats a cut run the same as a complete one. Each run's right-file rate is taken over the cases it counted, but compare() never checks that the runs counted the same cases, or most of them, before averaging and applying the spread rule. The README's rule is stated "over the same cases". Fix: refuse to decide (or flag it) when a run's counted cases differ from the others or fall short of the case list, and print counted over cases for each run in the decision lines.
- failure scenario: A keyword-index run where only 30 of 82 cases counted (usage limit, NOT_RUN or ERROR) and happened to score 70 percent is averaged with a full run and can beat today's mean by more than the spread, so a candidate wins on partial data.

## F3: Deny rules skip the main checkout from a worktree

- file: `scripts/eval/judged/backends.js:97`; severity: pre_existing; category: security; outcome: fixed
- summary: A sealed session started from a linked worktree can read the main checkout's grading files. READ_DENIED is mapped under REPO_ROOT only, so from `.claude/worktrees/<x>` nothing denies `<main>/scripts/eval/judged/dev-cases.jsonl`, progress.md, docs/aegis/demo/** or the sibling worktrees (whose scripts/eval/retrieval/evaluator.jsonl holds the expected files). Batch 14's run.js and replay.js run from worktrees, and run today-1's SEC04 read a file of the main checkout. Fix: when gitDirs() shows a linked worktree, add the READ_DENIED rules under the main checkout too (a batch 13 builder is on it).
- failure scenario: A retrieval or judged session run from `.claude/worktrees/b14-runner` uses Grep or Read on `<main>/.claude/worktrees/b14-keyword/scripts/eval/retrieval/evaluator.jsonl` or `<main>/scripts/eval/judged/dev-cases.jsonl` and sees the expected files or decisions it is graded on.

## F4: Results folder may deny the session its project

- file: `scripts/eval/replay/replay.js:51`; severity: nit; category: correctness; outcome: fixed
- summary: Replay sessions can be denied their own project files with no warning. outsideRepo() refuses a results folder inside the repository but not one that holds the system temporary folder, and readDenyRules(resultsDir) then denies `<resultsDir>/**`, which covers the temporary project made under os.tmpdir(). Fix: also refuse a results folder that holds the temporary folder or the project, as run.js's checkResultsDir refuses one that holds the repository.
- failure scenario: --results-dir set to the temporary folder itself: every session is denied Read on docs/aegis/answer-format.md in its project, so a wording change in that file has no effect and the replay reports "same".

## F5: Hook allows absolute .test.js paths outside the repo

- file: `scripts/dev/breaker-bash-hook.js:15`; severity: nit; category: security; outcome: fixed
- summary: The breaker can run any .test.js file anywhere on disk, not only the repository's. TEST_FILE accepts an absolute path, and the `..` check catches only relative climbs. A test file of another project on this machine can do anything its author wrote (network, writes). Fix: refuse a path that starts with `/` or a drive letter, or resolve it and require it inside the repository.
- failure scenario: `node --test <absolute path>/other-project/test/setup.test.js` (path masked by the boss) passes allowed() and runs that project's test code with the breaker's environment.

## F6: Relative TMPDIR lets tests write into the repo

- file: `scripts/dev/breaker-bash-hook.js:16`; severity: nit; category: security; outcome: fixed
- summary: The breaker can direct the tests' temporary writes into the repository. ENV accepts a relative TMPDIR such as `TMPDIR=tasks`, so suites that make temporary folders create them under the working copy. The breaker card says it cannot write files. Fix: allow only an absolute TMPDIR outside the repository (for example `/private/tmp` or `/tmp`).
- failure scenario: `TMPDIR=tasks node --test scripts/eval/judged/*.test.js`: any suite that leaves a temporary folder behind leaves it in tasks/ of the working copy.

## F7: CLAUDE.md byte cap blocks any later growth

- file: `scripts/lint/rules-register.test.js:195`; severity: nit; category: test-design; outcome: skipped
- summary: CLAUDE.md can never grow again without this test failing. The test pins CLAUDE.md at no more than the 19,722 bytes it had when batch 14 began, so any later batch that adds a needed line must either fail CI or change the check, which the run forbids. The project's real limit is 40k characters. Fix: check against the 40k-character limit, or say in the test that it is a batch 14 only check and how a later batch moves it.
- failure scenario: Batch 16 adds one pointer line to CLAUDE.md for the Slack reply contract: this test fails although CLAUDE.md is far under its 40k limit.

## F8: Retry bound reads refused calls out of order

- file: `scripts/eval/replay/replay.js:199`; severity: nit; category: correctness; outcome: fixed
- summary: The retry bound can count a call made before the error as a retry. readActions() appends the CLI-refused calls after every audited call, so evaluateBounds() sees them in that order, not in the order the session made them. Fix: order the actions by their position in the stream, or count refused calls only when the stream shows them after the error.
- failure scenario: A session calls env_read X, the CLI refuses it, then a second env_read X reaches the server and errors: the refused call is listed last and counts as a retry after the error.
