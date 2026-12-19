# Batch 14 security review, round 1

Range: `feat/batch13-answer-shape...wip/batch14-boss` at head 5a45bcca, captures under docs/aegis/demo/evidence/** left out. Method of the security-review skill: one finding pass (Opus, high, read-only), one false-positive filter pass per finding (Opus, high, read-only), findings under confidence 8 dropped. Focus: the breaker's Bash hook, the four worker cards, the replay harness's fake environment, the retrieval runner's wall.

1 finding kept.

## Vuln 1: command execution: `scripts/dev/breaker-bash-hook.js:14`

- Severity: medium to high (the filter's call: the hook is bypassed outright, and what runs is limited to files already on disk, run with no arguments).
- Confidence: finding pass 0.85, filter 8 of 10.
- Description: `FLAGS` accepted `--test-reporter=.+`, and a flag that matched skipped the `TEST_FILE` and `..` checks. Node's test runner imports a custom reporter like an `import()` specifier, in the runner process, so the module's top-level code runs.
- Exploit scenario: the breaker (whose card says it cannot write files) runs `node --test --test-reporter=./scripts/replay/replay-demo.js`; that script's top level runs child processes and writes under the temporary folder, and with `TMPDIR=tasks` in front the writes land in the repository. Any absolute path to a script on the machine passes too.
- Recommendation: allow `--test-reporter` only as a built-in name.
- Status: fixed on wip/b14-hookfix: test 607c882f (red: 8 commands allowed), fix 9da6c20e (`--test-reporter=(spec|tap|dot|junit|lcov)` only), suites c20ca4c9 (scripts/dev 14 of 14). Premise checked on a scratch fixture outside the repository: a custom reporter's top level ran; no built-in name loaded a look-alike file or package (`security-r1/premise.txt`).

## Found sound (finding pass, checked by reading)

- The hook: `SAFE` refuses shell operators, expansion and redirection; the word splitter groups quotes and expands nothing; `ENV` allows only `TMPDIR`; `--require`, `--import`, `-e`, `--eval`, `--env-file` and `--experimental-*` are refused; bad input fails closed (exit 2).
- The four cards (breaker, builder, scout, senior-specialist): no Agent tool, no permissionMode; the breaker carries the PreToolUse hook on Bash.
- The fake environment server: stdio only, every call audited to a 0600 append-only file opened with O_NOFOLLOW, answers only from the scenario's script.
- replay.js: revisions checked by `isRev` (no leading dash), scenarios from the fixed folder, results outside the repository, `--strict-mcp-config`, the judged deny rules and environment scrub, a per-session and a whole-run budget.
- The retrieval runner: case file and results outside the repository, case ids checked, setups through `protect()`, sessions through `runSut` (the judged wall), budget checked before each case; candidate names checked against the folder; compare.js escapes table cells.
- CLAUDE.md and the rules register weaken no gate.

## Raised later in the code review (not security-review findings)

The code review round 1 (`/code-review` at xhigh) added three hook and wall items, tracked in checks.md: absolute `.test.js` paths and a relative `TMPDIR` in the hook (nits, F5 and F6), and the pre-existing gap where a sealed session started from a linked worktree can read the main checkout's grading files (`scripts/eval/judged/backends.js:97`, fixed in batch 13's wall round 3).
