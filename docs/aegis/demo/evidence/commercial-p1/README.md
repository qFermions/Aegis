# Commercial package 1: a person's approval covers exactly what is sent, and nothing is sent twice

Everything here ran on one computer against the fake Slack (`apps/slack/e2e/fake-slack.js`) with invented people and
texts. No real Slack, no token, no model session.

| folder | what it holds |
|---|---|
| `baseline/` | the Slack suite (327 of 327) and the end-to-end test (29 of 29) on the base `f46896ef`, before any edit |
| `red/` | each new test run before its code: `approval-red.txt`, `page-red.txt`, `moved-folder-red.txt`; `approval-final-on-base.txt` is the first 18 tests in their final form against the base's code (all fail); `review-red.txt`, `review-2-red.txt` and `review-3-red.txt` the tests from the three reviews |
| `green/` | the suites after the first build, and after the reviews' fixes (`*-round-1-fixes.txt`, `*-round-2-fixes.txt`, `*-round-3-fixes.txt`, the last at `ffca58da`) |
| `review/` | `findings-round-1.md`, `-2.md` and `-3.md`, each finding with its outcome; `mutations.txt`, the guards taken out one at a time |
| `rollback/` | the version before this one on folders this one wrote: `check.js`, `check-2.js` and what they printed |
| `precommit/` | the pre-commit scan of every commit |

Local paths in the saved outputs are written `<worktree>`, `<scratch>` and `<home>`.
