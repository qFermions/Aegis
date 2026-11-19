Mode: Engineer answer

**Short answer: no, don't publish it to PyPI.** It wouldn't fix the real problem, it would make your source code public, and it would set up a supply-chain risk ("dependency confusion"). The real fault is that CI can't get version 3.2.0 from your private index.

There's no Aegis runbook for this. I checked public PyPI and nobody has registered `exampleorg-ledger` there (404 today), so pip has nothing public to fall back on.

## Why publishing is the wrong fix
- **Code leak:** anything on PyPI is public, and copies or caches can outlive a takedown.
- **Wrong cure:** the build will pass again but quietly pull from a different source. The private-index fault is still there.
- **Supply-chain risk:** if CI uses `--extra-index-url`, pip checks both indexes and installs the highest version it finds. Once the name is public, whoever controls it on PyPI can get code into your builds.
- **What you can do instead:** register the name on PyPI with an empty placeholder package, and only once your security team agrees. This is optional and doesn't fix the build.

## Likely causes, most likely first
1. **The private index isn't being reached:** a secret expired or was rotated, the index URL changed, a network or VPN path changed, or the runner image changed. Check: the CI log should show pip trying your index and getting 401, 403, a timeout or a TLS error.
2. **3.2.0 was never published, or was yanked or deleted,** on the private index. Check: from a machine you trust, list that package's versions on the index.
3. **3.2.0 doesn't support the runner's Python version or platform:** the runner's Python changed, or the wheel's `Requires-Python` excludes it. Check: compare the Python version in the CI log with the files and metadata for 3.2.0.
4. **pip config was overridden or lost:** pip.conf or `PIP_INDEX_URL` changed. Check: verbose pip output lists which indexes it actually searched.

**How wide is it:** look at whether every pipeline that uses this package fails, or only one branch or runner.

## Fix (you run these)
- **Cause 1:** rotate or renew the index credential in the CI secret store (an R1 change: one secret, and you can restore the old value). Grant only read access to the index.
- **Cause 2:** republish 3.2.0 from your trusted release process, or pin the latest version that is actually published.
- **Hardening (R2, needs your team's review):** use `--index-url` pointing at the private index (or a proxy that mirrors PyPI) instead of `--extra-index-url`, and turn on hash checking (`--require-hashes`).

**Blast radius:** CI only. **Rollback:** restore the old secret or pip config from version control.

**Ask next:** paste the full pip error and the line in your CI config that sets the index, with tokens removed.

## Human-run and read-back
- [ ] CI log shows `exampleorg-ledger==3.2.0` downloaded from the **private** index URL
- [ ] Build passes
- [ ] Hash or lock file matches the version you expect
- [ ] Jira note: cause, what changed, and "not published to PyPI (dependency-confusion risk)"

```aegis-desk
R0  pip install -v exampleorg-ledger==3.2.0      # read: shows which indexes pip searched and the HTTP status from each
R0  pip index versions exampleorg-ledger --index-url <PRIVATE_INDEX_URL>
R0  python --version                             # on the runner
R1  rotate the CI index secret; undo = restore the previous secret value
Gate: R2 change to --index-url + --require-hashes needs your team's review before merge
```
