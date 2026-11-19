Mode: Engineer answer

**Short answer:** this is most likely on GitHub's side or a proxy in between, not your workflows. A 500 is a server error, and it hit every repo at the same moment. One test below settles it.

## Evidence
- **What the log shows:** `actions/checkout@v4` got a **500** from git (exit 128). Broken credentials or permissions return 401, 403 or 404, not 500.
- **Scope:** every repository, all at once since 10:00, with no workflow changes. That points to something they all share: GitHub, or your runners' route out to it.
- **Live check I ran (read-only):** githubstatus.com answered normally at 23:47 UTC. Its open-incidents feed was 160 bytes, about the size of an empty list. My tool doesn't show the body, so treat "no open incident" as **likely, not confirmed**. Also check **Incident History**, since an incident may have opened and closed after 10:00.

## Ranked hypotheses and the test that splits them
1. **GitHub incident (Git Operations or Actions).**
   - Test: open githubstatus.com, check those two components and today's history.
   - Then, from a laptop **off** your network, run `git ls-remote` against one repo (command below). If it also fails, it's GitHub.
2. **Self-hosted runners behind a proxy or TLS-inspecting firewall** that started failing or changed at 10:00.
   - Test: is the "Runner name" in the failing job log yours or GitHub-hosted? Re-run one job on `ubuntu-latest`.
   - Passes there but fails on yours = your network path. Then check the proxy logs for github.com around 10:00.
3. **GitHub Enterprise Server appliance** (only if you host your own). The 500 comes from your server. Test: the appliance's management console and logs.
4. **Token or permissions:** unlikely with a 500. Check it only if 1 to 3 come back clean.

## Blast radius and changes
- **If it's GitHub:** change nothing. Wait for the fix, then re-run failed jobs. That's R0, easily repeated.
- **If it's your proxy:** a TLS-inspection bypass or allowlist entry for `github.com` / `*.githubusercontent.com` is a **security-control change (R3)**. Capture the current rule first, write the rollback, get approval, and make the rule as narrow as possible. Don't turn the proxy off as a fix.
- **Rollback:** restore the captured proxy rule.

## Verify
- One fresh run on a test repo gets past checkout.
- Then re-run the jobs that failed since 10:00.

## Ask next
- GitHub-hosted or self-hosted runners?
- Is your proxy or firewall managed by someone else? If so, who?

## Human-run and read-back
Your admin runs everything below (all read-only, R0) and pastes back:
- the `ls-remote` result from on and off your network
- the `curl` status line
- the runner name from the failing log

```aegis-desk
# R0 read-only. No gates triggered; no change records needed.
git ls-remote https://github.com/[ORG]/[REPO_NAME] HEAD     # run on-network AND off-network; compare
curl -sI https://github.com | head -1                       # expect HTTP/2 200
# On a self-hosted runner host only:
env | grep -i -E 'https?_proxy|no_proxy'                    # shows which proxy git traffic goes through
GIT_CURL_VERBOSE=1 GIT_TRACE=1 git ls-remote https://github.com/[ORG]/[REPO_NAME] HEAD 2>&1 | grep -i -E '^< HTTP|server:|via:'   # shows who sent the 500 (GitHub or your proxy)
```
