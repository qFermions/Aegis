Mode: Engineer answer
## Engineer answer
**Evidence read:** your ticket, and GitHub's Dependabot options reference (https://docs.github.com/en/code-security/reference/supply-chain-security/dependabot-options-reference, fetched 2026-11-19). That page says Dependabot opens one pull request per dependency unless you set up `groups`. It also says Dependabot normally stops at 5 open version-update pull requests per ecosystem entry. Security updates have their own limit of 10. I haven't seen your `dependabot.yml`, so the causes below are reasoning.

**Hypotheses** (why 40 and not 5):
1. The file has several `updates` entries (more than one ecosystem or directory), and each gets its own limit of 5. Test: count the entries in the file and group the 40 pull requests by their `dependabot/<ecosystem>/` branch prefix.
2. `open-pull-requests-limit` is set high. Test: search the file for that key.
3. Some of the 40 are security updates, and grouping version updates doesn't hold those back. Test: count the pull requests that link to a Dependabot alert.

**Recommendation:** in each `updates` entry, set a weekly schedule and add a group for minor and patch updates. Example for one npm entry; copy the `schedule` and `groups` part into each of your entries:

```yaml
version: 2
updates:
  - package-ecosystem: "npm"        # repeat per ecosystem/directory you have
    directory: "/"
    schedule:
      interval: "weekly"            # once a week
      day: "monday"
      time: "06:00"
      timezone: "Etc/UTC"           # set your own IANA zone
    groups:
      minor-and-patch:              # becomes the PR title/branch name
        applies-to: version-updates
        update-types: ["minor", "patch"]
    open-pull-requests-limit: 5     # majors still come as single PRs
```

- Each entry still gets its own weekly pull request. To get one pull request for the whole repository across ecosystems, use `multi-ecosystem-groups` (same page).
- Major updates aren't in the group, so they still arrive one per pull request. Don't add an `ignore` rule for them unless the team agrees to it.
- Security updates should keep arriving straight away, one per pull request.

**Blast radius:** this changes one config file in one repository. It touches only the pull requests Dependabot opens, not your code. Rollback: revert the commit. The 40 pull requests already open stay open, and I haven't confirmed whether Dependabot closes them on its own once the grouped pull request covers them. Once the grouped pull request appears, close the ones it covers. Stop if GitHub reports a config error on the commit.

**Verify:**
- In the repository, under Insights → Dependency graph → Dependabot, the last run shows no config error.
- On the next run, one pull request named after `minor-and-patch` lists many dependencies.

**Ask next:** which ecosystems and directories does the file list now? Paste it and I'll fill in every entry.

## Human-run and read-back
- **Change `dependabot.yml` to a weekly grouped schedule.** Runs it: a repository maintainer, through a normal reviewed pull request. Confirms first: the team agrees on the day and time zone, and the current file is saved for rollback. Verify: the Dependabot run log shows no config error, and the next run opens one grouped pull request. No runbook gate covers this.
- **Close the old pull requests the grouped one covers.** Runs it: a repository maintainer. Confirms first: the grouped pull request is open and lists those dependencies. Verify: the only open Dependabot pull requests are the grouped one, any majors and any security updates. No runbook gate covers this.

```aegis-desk
Gate: none
```
