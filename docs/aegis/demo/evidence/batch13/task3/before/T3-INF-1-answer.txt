Mode: Engineer answer
## Engineer answer
**Evidence read:** your ticket and the AWS page on lifecycle examples (https://docs.aws.amazon.com/AmazonS3/latest/userguide/lifecycle-configuration-examples.html, fetched 2026-11-19). The short answer is no. In a bucket with versioning on, `Expiration` does not delete anything. It adds a delete marker, and the export stays in the bucket as a hidden "noncurrent" version that you still pay for. Only `NoncurrentVersionExpiration` deletes those versions permanently.

**Hypotheses:**
1. **Hidden noncurrent versions are piling up.** Test: in the S3 console, open the bucket and turn on **Show versions**. Old exports listed under delete markers confirm it.
2. **The rule doesn't match the exports.** The prefix may be wrong, or the rule may be disabled. Test: Management → Lifecycle rules. Compare the rule's prefix with the export keys and check its status says Enabled.
3. **Unfinished multipart uploads are using storage.** Test: Storage Lens shows incomplete multipart upload bytes.
4. **Object Lock or a retention setting blocks deletion.** Test: Properties → Object Lock.

**Recommendation:** one rule, scoped to the export prefix. Get the data owner's OK on how long backups must be kept first.

```json
{
  "Rules": [{
    "ID": "db-exports-30d",
    "Filter": { "Prefix": "[EXPORT_PREFIX]/" },
    "Status": "Enabled",
    "Expiration": { "Days": 30 },
    "NoncurrentVersionExpiration": { "NoncurrentDays": 7 },
    "AbortIncompleteMultipartUpload": { "DaysAfterInitiation": 7 }
  }]
}
```

- Day 30: the export gets a delete marker. Day 37: the old version is permanently deleted. The 7 days give you a window to undo a mistake.
- When `Days` is set, S3 also removes the leftover delete markers on its own.
- Don't add `NewerNoncurrentVersions`. Each export has a date in its name, so it never has more than one old version. With that setting, nothing would ever be deleted.
- Lifecycle deletes in the background, so it can take a few days to show.

**Blast radius:** permanent deletion of export versions under that prefix that are older than 37 days. There is no undo after deletion. Before saving, export the current lifecycle rules as JSON so you can restore them. Stop if the prefix also matches anything that isn't an export, or if a retention policy needs more than 30 days.

**Verify:** a week after day 37, **Show versions** lists no exports older than 37 days. Storage Lens shows noncurrent bytes going down, and the bill flattens over the following cycle.

**Ask next:** does any policy (audit, insurance, contract) say how long database backups must be kept?

## Human-run and read-back
- **Replace the lifecycle rule on the export prefix.** Runs it: the AWS account owner for the bucket. Confirms first: the data owner approves the 30 + 7 day retention, and the current lifecycle JSON is saved. Verify: the rule shows Enabled with both expiration actions, and later, old noncurrent exports are gone. No runbook gate covers this.

```aegis-desk
Gate: none
```
