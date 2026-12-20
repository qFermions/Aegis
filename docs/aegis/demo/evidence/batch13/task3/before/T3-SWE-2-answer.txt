Mode: Engineer answer
## Engineer answer
**Evidence read:** your description of the problem, and GitHub's dependency caching reference (https://docs.github.com/en/actions/reference/workflows-and-actions/dependency-caching, fetched 2026-11-19). Mostly this is how GitHub is designed. A run can restore caches from its own branch and from the default branch. A pull request run can also restore caches from its base branch. A run can't restore caches made on child or sibling branches, so `main` can't read a cache saved on a feature branch. Caches saved by `pull_request` runs belong to the merge ref (`refs/pull/.../merge`). Only re-runs of that same pull request can restore them. I haven't seen your workflow file or run logs, so the ranking below is reasoning.

**Hypotheses:**
1. **Nothing ever saves a cache from `main` (most likely).** Test: in the repository, open Actions → Caches and filter by branch `main`. No entries means this is the cause.
2. **`main` runs only on a trigger that can't write to the cache**, such as `pull_request_target`, `workflow_run` or `issue_comment`. Runs like these can read the default branch's cache but can't save to it. Test: on a `main` run, look for a cache save warning in the post-cache step's log.
3. **Your key includes something branch-specific**, such as `github.ref`, `github.head_ref` or the commit SHA. Then even `main`'s own cache never matches. Test: compare the key printed in a `main` run's log with the keys listed on the Caches page.
4. **The cache was evicted.** GitHub deletes caches that haven't been used in 7 days, and evicts by last use above the 10 GB limit. Test: the dates and sizes on the Caches page.

**Recommendation:** have `main` save its own cache from a trusted trigger. Use a key with no branch in it, plus `restore-keys`. Feature branches and pull requests then fall back to `main`'s cache for free.

```yaml
on:
  push:
    branches: [main]
  pull_request:

jobs:
  build:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v6
      - uses: actions/cache@v4
        with:
          path: ~/.npm            # your dependency path
          key: ${{ runner.os }}-deps-${{ hashFiles('**/package-lock.json') }}
          restore-keys: |
            ${{ runner.os }}-deps-
```

- Don't put the branch name, `github.sha` or `github.run_id` in `key`.
- If you use npm, pip, Gradle or Go, the matching `setup-*` action's `cache:` option does the same job.
- Workflows on untrusted triggers should use `actions/cache/restore` or `cache-mode: read`. Don't give them write access (cache poisoning risk).
- Never put secrets in a cached path.

**Blast radius:** CI only. The change adds one `main` run per push and uses some cache storage. To roll back, revert the workflow commit. Stop if `main` runs start restoring caches made by untrusted triggers.

**Verify:** after one push to `main`, the Caches page lists an entry for `refs/heads/main`. The next `main` run's log shows the cache restored, and a new feature branch restores from `main` on its first run.

**Ask next:** paste the workflow's `on:` block, the `actions/cache` step, and the cache step's log lines from one `main` run.

## Human-run and read-back
- **Add a push-to-main trigger and a branch-free cache key.** Runs it: the repository maintainer, through a reviewed pull request. Confirms first: the Caches page shows no entry for `main`, and the current workflow file is saved for rollback. Verify: after the next push, a `refs/heads/main` cache exists and the following `main` run restores it. No runbook gate covers this.

```aegis-desk
Gate: none
```
