# t7-month-end-test-1 (software engineering: the software engineering lane)

Draft 20261120T130220348Z-31deea3e for cust-a, status draft, cost 0.3315012 US dollars (API-equivalent).

## The asker's message

> Our nightly CI job runs the Python unit tests at 23:30 and fails on the last day of every month with an assertion about an invoice due date. The same tests pass when we rerun them the next morning. Nothing in the code changed.

## Reply to the asker (draft)

This looks like a test that depends on the date and time it runs, not a change in your code. At 23:30 on the last day of the month, part of your setup may already think it is the next month, for example if the build server runs on a different time zone. Month-end date math can also give a different answer than on other days.

None of this is confirmed yet. It fits why a rerun the next morning passes.

For now you can rerun the failed job the next morning as you do today. To help pin it down, please send the full failure message with the expected and actual dates, and say which time zone the nightly job is scheduled in. Your development team or whoever maintains the tests picks this up next: they will add tests that pretend it is month-end late at night and fix whichever part disagrees.

## IT note (draft)

Mode: Engineer answer
## Engineer answer
**Evidence read:** only the message. No log, assertion text or code was pasted, so this is reasoning, not a reading of your pipeline. These details point to the cause: it fails only on the last day of the month, only at 23:30, a rerun the next morning passes, and the code did not change. A test that depends on the date and time it runs behaves this way.

**Hypotheses:**
1. **Two clocks disagree near midnight.** The CI runner, or one of the two clocks, uses UTC while the other uses local time. Or the code uses `datetime.utcnow()` while the test uses `date.today()`. At 23:30 local time on the last day, one clock may already be in the next month. A one-day gap matters only when it crosses a month, so only month-end fails. Test: freeze the clock at the last day 23:30 local, run under `TZ=UTC` and then under your local zone, and compare.
2. **Month-end arithmetic.** For example, `timedelta(days=30)` against "plus one month", or `replace(month=m+1)` with clamping. These agree on most days and split on the 30th or 31st. Test: freeze the clock at the last day 10:00. If it still fails, the cause is the arithmetic, not the time zone.
3. **The run crosses midnight.** The expected date is captured at the start of the run and the code reads "today" after 00:00. Test: log `now()` at the start of the test and at the assertion.

**Recommendation:** make "today" an input to the code. Pin it in the tests, and use one clock that is aware of time zones:
```python
# code: one clock, passed in
def due_date(issued: date, today: date | None = None) -> date: ...
# test: pin the dates that break it
import pytest
from freezegun import freeze_time  # third-party [unconfirmed: check the vendor page]
@pytest.mark.parametrize("ts", ["2026-01-31 23:30", "2026-02-28 23:30", "2026-04-30 10:00"])
def test_due_date_month_end(ts):
    with freeze_time(ts, tz_offset=0):
        ...
```
The maintainer opens this as a pull request on a new branch, and a second maintainer reviews it. Reverting the pull request is the rollback.

**Blast radius:** the test suite, plus the invoice due-date function if hypothesis 2 shows a real bug. In that case real invoices issued at month-end may carry wrong due dates. Stop and tell the billing owner before changing any due-date logic that customers see.

**Verify:** the pinned month-end cases pass under both `TZ=UTC` and your local zone, and the next real month-end nightly run is green.

**Ask next:** paste the full assertion message (expected and actual dates), the runner's time zone (`date` and `echo $TZ` in the job), and how the 23:30 schedule is defined.

## Human-run and read-back
- **Add pinned-clock month-end tests and inject the clock.** Runs it: the repository's maintainer, through a reviewed pull request. Confirms first: the new tests fail on the current code under the frozen month-end time. Verify: the tests pass under UTC and local zones, and the month-end nightly run is green. No runbook gate covers this.
- **Fix the due-date arithmetic, only if hypothesis 2 holds.** Runs it: the maintainer, with the billing owner's approval. Confirms first: the billing owner agrees on the correct month-end due-date rule. Verify: the parametrized month-end cases return the agreed dates. No runbook gate covers this.

## Details
- No runbook covers this; these steps are reasoning, not a known fix.
- No public host was named, so there was nothing to look up. Python and freezegun have no page on the documentation list, so nothing was fetched.
- Aegis only advises; the maintainers make every change.
- Jira note: "Nightly CI fails at 23:30 on the last day of each month with an invoice due-date assertion; a rerun the next day passes. Suspect a time-zone or clock mismatch, or month-end arithmetic. Next: pinned-clock tests at month-end under UTC and local time zones."

```aegis-desk
Gate: none
```

## Lookup log (the record this draft's claims are held to)

1. directory UDEMOA04: ok: directory: no person with this Slack user id

## Problems the app found

- reply: 153 words, more than 150
- reply: promises a time the ticket did not set ("today")

## The session's tool calls

- Read
