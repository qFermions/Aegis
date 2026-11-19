Mode: Engineer answer
## Engineer answer
**Evidence read:** I had only the ticket text, no kubectl output, plus the Kubernetes CronJob docs page (https://kubernetes.io/docs/concepts/workloads/controllers/cron-jobs/, fetched 2026-11-19). **Yes, a CronJob can run twice.** That page says a CronJob creates a Job "approximately once" per scheduled time, that "two Jobs might be created" in some cases, and that your Jobs "should be idempotent." A Job can also run its Pod more than once. Neither needs a deploy.

**Hypotheses:**
1. **One Job, two Pods.** The first Pod sent part of the batch, then died (out of memory, evicted, node drained) and the Job retried from the start. This fits "some customers" best. Test: `kubectl describe job <job> -n <ns>` and `kubectl get pods -n <ns> -l job-name=<job>`. Two Pods with one Failed or OOMKilled confirms it.
2. **Two Jobs for the 02:00 slot**, for example after a controller restart or failover. Test: `kubectl get jobs -n <ns> -o custom-columns=NAME:.metadata.name,SCHED:.metadata.annotations.batch\.kubernetes\.io/cronjob-scheduled-timestamp,START:.status.startTime` (the annotation needs v1.32+). Two Jobs with the same scheduled time confirms it.
3. **Two CronJobs send invoices**, for example a copy in another namespace or Helm release. `concurrencyPolicy` never stops that. Test: `kubectl get cronjobs -A`, then look for the same image and schedule.

**Recommendation:** Kubernetes only promises "at least once," so the lasting fix belongs in the app. Each invoice claims a row before it is sent, and a second run skips it:
```sql
CREATE TABLE invoice_sends (
  invoice_id text NOT NULL,
  period     text NOT NULL,
  sent_at    timestamptz,
  PRIMARY KEY (invoice_id, period));
-- before sending each invoice:
INSERT INTO invoice_sends (invoice_id, period) VALUES ($1, $2)
ON CONFLICT DO NOTHING;  -- 0 rows inserted = already claimed: skip it
-- after the mail provider accepts it:
UPDATE invoice_sends SET sent_at = now() WHERE invoice_id=$1 AND period=$2;
```
If your mail provider accepts an idempotency key, also pass `invoice_id:period`. A row that was claimed but has no `sent_at` means a crash mid-send: check those by hand, don't resend them automatically.

Then tighten the CronJob spec. This makes duplicates less likely but can't rule them out:
```yaml
spec:
  concurrencyPolicy: Forbid
  startingDeadlineSeconds: 600
  timeZone: "Etc/UTC"        # your zone
  jobTemplate:
    spec:
      backoffLimit: 0        # no automatic whole-batch retry
      template:
        spec:
          restartPolicy: Never
```

**Blast radius:** only the invoice job. Rollback: revert the manifest. The table is new and changes no existing data. Stop if you can't make the claim atomic, for example because the Pods share no database. Tonight's 02:00 run carries the same risk. If the guard isn't live by then, the job owner can pause the CronJob (`spec.suspend: true`) and run it once by hand.

**Verify:** two back-to-back runs in staging send each invoice once. Tonight's Job shows one Pod, Succeeded.

**Ask next:** paste the `describe job` and `get pods` output before that history is deleted. Kubernetes keeps only 3 successful Jobs and 1 failed Job by default. To find which customers got two invoices, check your mail provider's log for 02:00.

## Human-run and read-back
- **Save the Job and Pod output from last night.** Runs it: the cluster owner. Confirms first: nothing; it's read-only. Verify: the saved output shows which hypothesis holds. No runbook gate covers this.
- **Pause the invoice CronJob for tonight, if needed.** Runs it: the job owner. Confirms first: finance agrees to a manual send. Verify: no Job is created at 02:00. No runbook gate covers this.
- **Add the send-claim table and check.** Runs it: the app's developer, through code review. Confirms first: two runs in staging send once. Verify: each invoice has exactly one row. No runbook gate covers this.
- **Apply the stricter CronJob spec.** Runs it: the cluster owner, through your change process. Confirms first: the current manifest is saved for rollback. Verify: the CronJob shows Forbid, backoffLimit 0 and the time zone. No runbook gate covers this.

```aegis-desk
Gate: none
```
