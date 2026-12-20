# Batch 13: /security-review, second range (316946ef..9c7f4efa)

Run on 2026-12-19 by the skill's method, at the owner's request: one sub-task finds vulnerabilities (an Opus worker at high effort, read-only), then one sub-task per finding filters false positives. It reported no finding, so no filtering pass ran. This is the part no security review had read: the breaker and code review fixes, the R2 wall fixes and wall round 3.

## How each item below the bar was closed

1. **Acted on.** This run's staged case files moved from `~/aegis-runs/` to `~/aegis-demo-runs/cases/`, which every sealed session is denied whole. No session had read them: the run records list each read outside the copy, and the only one in batches 13 and 14 is a runbook (SEC04, batch 14).
2. **Accepted.** It needs two launchers with different temporary folders at the same time; already listed in `breaker-r2-fixes/fixes.md`.
3. **Closed by batch 16** (its breaker round 2, B2).
4. **Accepted.** A limit the code comment names; no run starts from a nested worktree.
5. **Closed by batch 16** (its breaker round 1, W3): such a path is refused.
6. **Listed as a bug**, older than this range (report section 9).
7. **Listed as a bug** already (report section 9).
8. **Accepted.** The judge's session, the one that holds the expected decisions, keeps no transcript (`--no-session-persistence`), so a transcript could show only another answer. `outside_reads` in each run's records would list such a read, and none does.
9. **Closed.** The live check shows the CLI refusing each spelling (`wall-live-check/b13-runs.txt`).

The reviewer's report, as returned:

---

# Security review: 316946ef..9c7f4efa (evidence captures left out)

**No findings.** Nothing newly added by this range reached the bar (confidence 0.8 or more, with a concrete exploit path).

One item under "Below the bar" deserves action before the next paid run, although this range did not cause it: the case files under the home folder's `aegis-runs/` (item 1).

Method: static read of the diff and of the files as they stand at 9c7f4efa (`git diff --stat 9c7f4efa -- scripts` is empty in the working tree). No project code or tests were run, and no sealed session was started. For how the CLI applies a rule, I relied on the saved live check `docs/aegis/demo/evidence/batch13/wall-live-check/b13-runs.txt` (69 of 69 rows hold).

## What was read

**`scripts/eval/judged/backends.js`**
- `gitDirs`: reads `.git`, then `commondir`. The three-entry result with a last part of `.git` identifies a linked worktree correctly. Any other layout falls back to the worktree's own rules.
- Linked-worktree block: every `READ_DENIED` pattern is repeated under the main checkout, as given and as resolved. Where a pattern's folder holds the session's own worktree, each sibling entry is denied whole. `holdsRepo` compares both forms with case folded, so its only exemption is a folder that really holds the session's checkout.
- Listed worktrees: an absolute or relative `gitdir` value resolves correctly. Both the entry and its contents are denied.
- Shape state rules: they sit in `readDenyRules`, so a session with no state file of its own also gets them. They cover `os.tmpdir()`, the fallback folder, `/tmp` and `/private/tmp`, as given, as resolved and through the `/tmp` and `/var` links. The temporary write file (`state.json.<pid>.tmp`) is in the same folder.
- `/proc`: the entry and its contents are denied with the absolute `//` form.
- `sutArgs`: arguments are still an array with no shell. `--ticket` and the state path come from the launcher, never from the ticket. Moving `--include-partial-messages` changes no permission.
- `shapedTurn`: a cut turn is recovered only from its own random state folder, which is dropped in `finally`.
- `scrubEnv`: not changed by the range; still applied.

**`scripts/eval/judged/paths.js`** (not changed, read because the wall uses it)
- `isInside`, `foldCase` and `effectivePath` behave as the new block needs, including for paths that do not exist yet.

**`scripts/demo/shape-check.js`**
- `newShapeFile` uses `mkdtemp` (0700, random name), also on the stale-TMPDIR fallback. The state file is 0600, created exclusively, then renamed.
- `readShapeState` checks the type of every field and parses JSON only. The answer is never used as a path, a command or code.
- Fault details hold counts, fixed labels and ids, never the answer's own words, so a session cannot inject text through the send-back.
- `dropShapeFile` deletes only a folder with the fixed prefix that holds `state.json`.
- The `stop_hook_active` change can only keep a count. It cannot give a session more sends.

**`scripts/demo/shape-hook.js`**
- The state path must be absolute and comes from the launcher's arguments. Stdin is capped and parsed as JSON. `--ticket` is matched exactly. Failure lets the stop go ahead, and the launchers that own the output check the answer again.

**`scripts/ask-aegis.js`**
- `protect()`: the new second pass only masks more, so it exposes nothing that was masked before. It covers a bracketed local part, a bracketed domain and `name@example[.]com`.
- The typed file still gets the text after `protect()`.
- The recovered answer comes from this ask's own state file and follows the same save path as a normal answer. The stderr reason is a fixed state or result subtype, not session text.

**`scripts/aegis-chat.js`**
- The asker's-voice chat drops the shape hook, not the wall. Its deny rules still include every shape state folder.

**`scripts/demo/customer-desk.js`**
- The session's own answer goes to the checks and the answer file; the person sees the version with the fault line. An answer left at fault is now kept out of the replay cache, which narrows what can reach a later ticket. No data crosses customers on the recovery path.

**`scripts/eval/judged-eval.js`**
- The dry run prints placeholders for the ticket, state, audit and typed files. It prints local deny paths, as before, and no ticket or answer text. The new stderr line holds a case id and a fixed note.

**`scripts/mcp/aegis-tools/tools.js`**
- The early return in `inScope` skips only the count, not the guard. `net_http` and `net_tls` call `pin()` next, which repeats the same address or name check. `net_dns` runs `checkName` before `inScope`. A refused host still causes no query. Redirect hops meet the same two steps.

**`scripts/eval/judged/checks.js`, `scripts/demo/answer.js`, `scripts/demo/senior-rules.js`**
- Text readers only. The answer reaches no path, command or prompt through them.

**`scripts/eval/judged/report.js`**
- Adds counts and case ids to the report, no answer text.

**`scripts/eval/judged/fixtures/fake-claude.js`, `scripts/demo/fixtures/answers/*.txt`**
- Test fixtures, not on a production path.

**`CLAUDE.md`, `docs/aegis/answer-format.md`, `scripts/mcp/aegis-tools/README.md`, `progress.md`, `checks.md`**
- Documentation, read in the diff; `checks.md` only in part. The `CLAUDE.md` change restores the rule against looking up a host the ticket gives as suspect, which is safer.

## Below the bar

1. **Other runs' case files are readable** (`scripts/eval/judged/backends.js`, `DEFAULT_RUN_ROOT` and `caseDirs`). Dropped because the range did not add it, and the code comment states that custom folders are not on the list.
   - The wall denies `aegis-demo-runs` in the home folder, plus the current run's own case folder.
   - Seven case files now sit in seven folders under the home folder's `aegis-runs/` (two `dev-cases.jsonl`, five `cases.jsonl`). I listed their names and did not open them.
   - By the rules as written, a judged session can read the other six, and ask-aegis, the chat and the desk can read all seven.
   - The batch 13 records say no session read a path outside its copy, so I know of no actual leak there.
   - Suggested action: deny `aegis-runs/**` as well, or move those files under `aegis-demo-runs/`.
2. **Two launchers with different TMPDIR values** (`backends.js`, shape state rules). A session started with `TMPDIR=/private/tmp` does not deny `aegis-shape-*` under another launcher's `/var/folders/<id>/T`, and any custom TMPDIR has the same gap. It needs two sessions at once (or a killed launcher), different environments and a steered search. Already recorded under "Not checked" in `breaker-r2-fixes/fixes.md`. Starting every launcher with the same TMPDIR avoids it.
3. **Session started from the main checkout** (`backends.js`, `dirs.length === 3`). The listed-worktree rules apply only when the session starts in a linked worktree, so a worktree outside `.claude/worktrees` stays readable from the main checkout. This was so before the range. `git worktree list` shows none there today, and batch 16 closes it.
4. **Nested worktree, or one made after the rules are built** (`backends.js`, the `shortcut:` comment). Documented limit; no current run starts from a nested worktree.
5. **Paths with glob characters in a deny rule** (`backends.js`, `absoluteReadRule`). A worktree or results path with brackets or a star would give a rule for another path. The operator chooses these paths, not a ticket, and batch 16 refuses them.
6. **`name@example[dot]com` is not masked** (`scripts/ask-aegis.js`, `BRACKETED_ADDRESS`). The domain has no literal dot, so the second pass leaves it. It was unmasked before the range too, and the code claims only domains with a dot.
7. **The desk's intake does not mask a bracketed address** (`scripts/intake/intake.js:191`). Same class as R2-O2, in a file this range does not change. Already listed as open in `progress.md` and `fixes.md`.
8. **The CLI's own session transcripts in the home folder are not on the deny list** (`backends.js`, `READ_DENIED`). Judged turns keep their session so a follow-up can resume. Not changed by the range, and I did not check whether the CLI itself refuses such a read.
9. **Other macOS path spellings** (`/System/Volumes/Data`, `/.nofollow`, `/.vol`, the boot volume's link). No rule here names them, but the saved live check shows the CLI refusing each one. Batch 16's extra rules for them do not change this result.

## Not checked

- No real session was seen refusing an `aegis-shape-*` folder or `/proc`. The live check used other invented folders, and `fixes.md` lists both as unproven.
- Linux and Windows behavior was read in the code only.
- The test files were read only in part, so this report does not vouch for their coverage.
