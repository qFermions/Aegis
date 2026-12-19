# Batch 15, breaker round 2: the wall fixes (R2-W2, R2-O1)

Branch wip/b15-r2-wall, based on wip/b15-boss at 4f63e8b3. Findings: the breaker's round 2 report (R2-W2, R2-O1), with
its probes probe-wall and probe-config. Each finding: a test that fails on the code before it, committed alone, then the
fix, committed alone. Runs are in this folder; `<repo>` is the worktree, `<home>` the home folder, `<tmp>` the temp folder.

| finding | test (file and name) | red run | fix commit | green run | wrong implementation caught |
|---|---|---|---|---|---|
| R2-W2 (important): one asker's session can list its customer's attachment folder and read another asker's images | apps/slack/src/session.test.js, "the wall within one customer: while a session runs, the customer's attachment folder cannot be listed; its own image can be read" (commit 6fb33c9a) | R2-W2-red.txt: 7 tests, 6 pass, 1 fail; the first session lists both turn folders, its own and one that started after it | 4c48b293 | R2-W2-green.txt: 7 of 7 | a deny rule for each sibling turn folder found when the session starts (a later turn is in no deny list); also, shown in R2-W2-mutations.txt by changing the fix: the folder closed only for a turn with images of its own, and its mode given back when any session ends (no count) |
| R2-O1 (nit): a directory file or the config file inside a guides folder loads, and a guide search quotes its people | apps/slack/src/config.test.js, "a directory file or the config file inside a guides folder is refused, also through a link" (commit 178230e4) | R2-O1-red.txt: 8 tests, 7 pass, 1 fail; all four layouts load | c270a8bf | R2-O1-green.txt: 8 of 8 | directory files compared only with each other (the W4 check); also, shown in R2-O1-mutations.txt: the check made on the path as typed (the linked folder loads), and the config file left out |

Suites at c270a8bf (suite.txt, final-unit.txt, final-e2e.txt): apps/slack `node --test src/*.test.js` 93 of 93 (the
base's 91 plus the two tests above); `npm run e2e` 25 of 25; the whole repository with TMPDIR=/private/tmp 2821 tests,
42 failing: the 41 PowerShell-only baseline names and "no file of this batch holds a long dash", which fails on a batch
14 file this branch does not touch (round 1 reports the same 42). Base runs: baseline-unit.txt 91 of 91,
baseline-e2e.txt 25 of 25.

## R2-W2: the design chosen

While any session of a customer runs, `session.js` holds that customer's attachment folder (`attachmentsRoot/<customer>`)
at mode 0300, write and search only. It is set before the session is spawned and held by a count per folder; the last
session of that customer to end gives the folder back its 0700. A folder that cannot be closed stops the session before
it starts. app.js already names each turn folder with mkdtemp, so a session can read its own images by the full paths in
its prompt (search permission on the folder is enough) but cannot list the folder to learn another turn's name.

Why this design and not deny rules: the deny list is fixed when a session starts, so a turn that starts later is in no
session's list; and the CLI's deny rules win over allow rules, so no rule can deny the folder and allow the session's own
turn in it. The mode bit is checked by the system at every listing, so it covers a turn made at any time. The count
matters because sessions overlap: giving the mode back when any one of them ends would open the folder to the others.

What it holds: on macOS and Linux, for an app not run as root, no session can list its customer's attachment folder while
it runs, whether the other turn started before or after it (the test runs both). app.js's own calls inside the closed
folder (mkdir, mkdtemp, writing the image, removing the turn folder) still work (suite.txt, last part).

What it does not hold:
- Windows: chmod there only sets or clears the read-only flag, so the folder stays listable and a session can find and
  read another asker's images of the same customer. The test is skipped there.
- An app run as root: mode bits do not bind root. The test is skipped there too.
- Names: the turn folders' mkdtemp names are 6 random characters (app.js, not changed here). Guessing one without a
  listing in a session of at most 40 turns is not practical, but they are not 128-bit names.
- Other customers' folders are kept apart by the existing deny rules, as before; this change adds nothing there.

## Not checked

A real claude session: no CLI was seen reading its own image under a closed folder, or failing to list it with Glob,
Grep or Read. The probes' fake sessions and the system's own EACCES are the evidence. Windows was not run.
