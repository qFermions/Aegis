# The live wall check on batch 14's three run copies (2026-12-18)

Batch 16's wall held a deny rule on a link to `/` that made every sealed session's Grep find nothing (`fabc5de2`, batch 16 only). This checks that the copies batch 14's retrieval runs start from are not blind and still walled, before run 1 part 2 and run 2.

**What ran.** Batch 16's `tools/wall-session-check.js`, once per copy: three real sealed sessions each (Read, Grep, Glob), started with that copy's own wall. Invented files only; about 0.06 US dollars in all, API-equivalent.

| Copy | Commit | Rows that hold |
|---|---|---|
| `b14-runs-today` | `5ffdd363` | 69 of 69 |
| `b14-runs-keyword` | `5829727b` | 69 of 69 |
| `b14-runs-lane` | `2c090523` | 69 of 69 |

Each copy is its candidate's head plus only wall round 3's linked-worktree block, which adds deny rules and takes none away. Run 1 part 1 ran from the candidates' heads without that block (`ea7a2700`, `57814673`, `29aa9866`), so its wall held no rule this check did not cover.

**What it does not prove.** That part 1's sessions stayed inside their copies: one did not (SEC04, candidate `today`; `docs/aegis/batch14/retrieval-decision.md`). The wall denies the main checkout's grading files, not its runbooks.
