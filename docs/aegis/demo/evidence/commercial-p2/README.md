# Commercial package 2: whole guide passages, claims held to their source, and a guides only customer

Invented guides, people and devices; fake adapters; a scripted session in place of a model. No model session ran for this
package, so how well a session uses the longer passages is not measured here.

| folder | what it holds |
|---|---|
| `red/` | each part's tests before its code: `guides-red.txt` (17 of 47 fail for the intended reasons), `guide-search-red.txt`, `claims-red.txt` (12 fail), `guides-only-red.txt`, `merge-seams-red.txt` (found when the parts met); `review-*-red.txt`, `recheck-red.txt`, `advice-red.txt` and `last-read*-red.txt`, the tests from the three reads; `windows-ci.txt` and `windows-ci-2.txt`, the tests that failed on Windows only |
| `green/` | the suites after the merge, and after the review's fixes |
| `review/` | `findings.md`, each finding of the three reads with its outcome, and the known limits |
| `search-words-before-after.txt` | the guide pages found for simulated messages with and without their function words |
| `battery-51e2367f/`, `battery-d6d9b095/` | the whole repository's checks before and after the third read's fixes: the same 41 known failures |
| `final/` | the suites at the last code commit, the size of the change, the planning files' hashes, and package 2 taken back alone |
| `precommit/` | the pre-commit scan of every commit |

Local paths in the saved outputs are written `<worktree>`, `<scratch>` and `<home>`. A long dash in a test's name is written as a short one.
