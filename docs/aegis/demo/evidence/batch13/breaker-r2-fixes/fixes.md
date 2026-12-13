# Batch 15 breaker round 2: three findings in batch 13's shared session code

Branch `wip/b13-r2fix`, from `feat/batch13-answer-shape` at `9ddadf07`. Findings as written in the breaker's report
(R2-W1, R2-O2), and R2-W1b, which the coordinator added from another builder's report. Each fix has a test committed alone first, red on the code as it stood, then the fix alone, green. Runs
are saved here with this machine's home folder written `<home>` and the worktree `<repo>`.

| finding | test (file and name) | red run | fix commit | green run | wrong implementation caught |
|---|---|---|---|---|---|
| R2-W1: another live session's shape state file (its last full answer) was not denied; only a session's own folder was | `scripts/eval/judged/shape-wall.test.js`, "R2-W1: every sealed session is denied every session's shape folder, in every form of the temporary folders"; and the pinned list in `scripts/eval/judged/backends.test.js`, "the read limits: the deny list is pinned..." (entries added, none removed) | `w1-red.txt` at `791d757d`: 45 tests, 2 fail (the new test, the extended pin) | `fc149903` (`scripts/eval/judged/backends.js`, `readDenyRules`) | `w1-green.txt`: 105 of 105 (the four wall suites, shape-hook, shape-check, shape-loop); 60 of 60 under `TMPDIR=/private/tmp` with `cli.test.js` | only the session's own folder denied (the code as it stood); only `os.tmpdir()` as given, missing its real form (`/var/folders` against `/private/var/folders`); `/tmp` and `/private/tmp` left out (a state folder made under a stale TMPDIR); the rule only for a session with a state file of its own (the chat in the asker's voice). Each was put in place and failed the test (`w1-green.txt`, mutation check) |
| R2-O2: `protect()` split on brackets before masking addresses, so `[jane.doe]` before `@example.com` reached the prompt | `scripts/ask-aegis.test.js`, "R2-O2: an address with a bracketed piece is masked; placeholders and the text around them stay" | `o2-red.txt` at `7bde35e6`: 36 tests, 1 fail | `68630147` (`scripts/ask-aegis.js`, `protect`) | `o2-green.txt`: 147 of 147 (ask-aegis, aegis-chat, start-aegis, judged CLI and setup, tool server) | the split-then-mask as it stood; the plain address mask run again on the joined text (the finding's one-line fix: a `]` is not a local-part character, so it finds nothing new); brackets read as part of every address (rewrites the admin placeholder); a domain that takes the sentence's period; an unbounded local part (12.8 to 14 s on a 120 000-character run). Each failed the test (`o2-green.txt`) |
| R2-W1b (another builder's report, not shown by a real session): the prompt goes to the CLI as `-p`, and no rule covered `/proc` (0 of 29 rules), so on Linux a session could read a concurrent session's `/proc/<pid>/cmdline` | `scripts/eval/judged/shape-wall.test.js`, "R2-W1b: every sealed session is denied /proc and everything under it" (simulated: reads the settings the launchers build, no other process); the pinned list in `backends.test.js` gets `Read(//proc)` and `Read(//proc/**)` | `w1b-red.txt` at `94651317`: 46 tests, 2 fail (the new test, the extended pin) | `3c1ccf26` (`scripts/eval/judged/backends.js`, `readDenyRules`) | `w1b-green.txt`: 106 of 106 | no `/proc` rule (the code as it stood); `Read(/proc/**)`, which the CLI reads relative to the project; `/proc/**` without `/proc` itself (the process list); the rule only with a state file of the session's own (the chat in the asker's voice). Each failed the test (`w1b-green.txt`) |

## What the W1 rule is

`readDenyRules`, which every session's settings go through, lists `Read(//<form>/aegis-shape-*/**)` for `os.tmpdir()`,
`makeTempDir`'s fallback (`systemTempDir()`), `/tmp` and `/private/tmp`, each in every form `shapeDirForms` gives a
folder (as given, as resolved, through the `/tmp` and `/var` links). On this machine: `//var/folders/<id>/T`,
`//private/var/folders/<id>/T`, `//tmp`, `//private/tmp`. The judge gets them too (it has no tools). The session's own
folder rule stays as it was.

Entry points whose settings were confirmed to carry it, each launched for real with the fake CLI that logs its
arguments: the judged runner's first turn and its follow-up (`runSut`), ask-aegis, the desk, the chat with the tool
server, without it, and in the asker's voice (no shape hook of its own), plus `sutArgs` with no state file (a session
whose own folder could not be made). The Slack session of batch 15 (`apps/slack/src/session.js` on the batch 15 line)
builds its settings with `backends.sutArgs` too, so it carries the rule once batch 13 is merged up; it is not on this
branch and was not run.

The hook is a process of its own, outside the session's permission rules: the real sessions of batch 13 task 1
(`../task1/real-sessions.md`, `../task1/real-hook-works-r2.txt`: "state file written: true") wrote the state file with
its own folder already denied, and the new rules are of the same kind. The hook suites (`shape-hook.test.js`,
`shape-check.test.js`, `shape-loop.test.js`) are green in `w1-green.txt`.

## What the W1b rule is

`readDenyRules` adds `Read(//proc)` and `Read(//proc/**)` after the shape folder rules, for every session (the judge
too). The entry points checked: the judged first turn and follow-up, ask-aegis, the chat with and without the tool
server and in the asker's voice, a session with no state file (each from the builder the launcher calls), and the desk
launched with the fake CLI. Nothing a session does reads `/proc`: the tool server and the shape hook are processes of
their own. On macOS and Windows the rules name nothing.

## What the O2 change is

After the bracket split masks each piece, a second pass over the joined text masks an address whose local part or
domain holds a bracket token, when its domain has a dot. A match with no bracket is a placeholder by then;
`[UPN]` before `[@Aegion_DOMAIN]` (no dot) stays. PowerShell's `[pscustomobject]@{...}` is not an address (no domain
label after the `@`). The local part is bounded at 64 pieces: unbounded, the first draft took 14 s on a 120 000-character
run with no `@` (`time-protect.js` here, timings in `o2-green.txt`); bounded, 17 to 24 ms on every worst case tried,
against 1 to 15 ms before the fix.

## Whole repository

At `3c1ccf26` (all three fixes), `node --test` from the worktree root, compared with
`../tools/compare-failing.js` against the 41 PowerShell-only names of `../../batch12/baseline/failing-names.txt`
(`full-run-compare.txt` here):

- With `TMPDIR=/private/tmp` (the form batch 13's comparisons use): 2717 tests, 2675 pass, 41 fail, 1 skipped; the
  same 41 names, none new, none gone.
- With the machine's default TMPDIR: 2717 tests, 2653 pass, 63 fail; the 41 and 22 more. The same four test files run
  at the base commit `9ddadf07` (an exported copy) fail the same 22 names, and at head the same 22: they come from the
  `/var/folders` temporary folder (a `/var` link that `security-audit.js` and the memory installer refuse, and the two
  `cli.test.js` path compares of CR2-2), not from this work. Three of the four test files do not name `backends.js` or
  `ask-aegis.js`.

## Decisions

- The W1 rule is in `readDenyRules`, not in `sutArgs` under the state file: the chat in the asker's voice and a session
  whose state folder could not be made have no state file and must still be denied the others'. This changes the deny
  list of `sutArgs({ prompt })`, which `backends.test.js` pins exactly, so the pin got the new entries (three lines added here and two for R2-W1b,
  none removed, the assertion unchanged). The brief said not to rewrite an existing test; this is the one existing test
  touched, and only by adding the rules it now pins.
- R2-W1b's rules are in `readDenyRules` too, not in `sutArgs` alone as the coordinator's brief put it: in `sutArgs` alone
  the judge's deny list would differ from the sessions' base list, which `exam-wall.test.js` holds equal. The pin got
  the two rules, as for R2-W1; no other test needed a change and no session needs `/proc`.
- The new rules sit between the `.git` rules and the run-folder rules, so the existing order checks
  (`backends.test.js` with a run folder, `exam-wall.test.js` with a case folder) pass unchanged.
- The O2 fix masks a bracketed address only when its domain has a dot, so all-placeholder forms stay as typed.
- The whole-repository comparison runs with `TMPDIR=/private/tmp`, as batch 13's own comparisons did: under the macOS
  default TMPDIR 22 older tests fail on the base commit too (two `cli.test.js` path compares, `../code-review.md`
  CR2-2, and tests that refuse the `/var` link); that run is saved beside the first in `full-run-compare.txt`.

## Not checked

- A real `claude` session: that the CLI matches the `*` inside `aegis-shape-*` (gitignore style, as its documentation's
  `Read(~/Documents/*.pdf)` example) and so refuses the read. Every check here reads the settings the launchers build.
- Two sessions started with different TMPDIRs: a session denies the `aegis-shape-*` folders under its own `os.tmpdir()`,
  `/tmp` and `/private/tmp`, not under another session's custom TMPDIR.
- Windows: the `/tmp` and `/private/tmp` rules resolve to a drive's `\tmp`, harmless and unused; not run there.
- R2-W1b on Linux: no test ran on Linux, and that the CLI refuses a Read under `/proc` (a pseudo file system) is not
  shown by a real session; `/proc/<pid>/fd/*` links to other files were not looked at.
- The O2 masking elsewhere: `scripts/intake/intake.js` (`redactEmails`) uses the same `replaceEmails`, which does not see
  a bracketed local part or domain; not changed here (listed for the coordinator).
