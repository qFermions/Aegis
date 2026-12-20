Mode: Engineer answer
## Engineer answer
**Evidence read:** No evidence given; this is reasoning. The ticket says the nightly backup job to the object store fails with "AccessDenied" since the storage keys were rotated on Tuesday.
**Hypotheses:**
1. The job still holds the old key. Test: compare the key id in the job's config with the active key ids on the storage account.
2. The new key lacks write rights on the backup bucket. Test: read the key's policy for that bucket.
**Recommendation:** the backup job's owner puts the new key in the job's secret store entry and reruns the job once:

```text
backup job secret: storage-key-id = <the new key id>
```

**Blast radius:** the backup job only. Rollback: the old key is already revoked, so there is none; stop if the rerun still fails.
**Verify:** the rerun ends with a success line and a new backup object with today's date.
**Ask next:** do any other jobs use the same storage key?

## Human-run and read-back
- **Put the new key in the backup job's secret.** Runs it: the backup job's owner. Confirms first: test 1 shows the job holds the old key id. Verify: the rerun ends with a success line and today's backup object exists. No runbook gate covers this.

```aegis-desk
Gate: none
```
