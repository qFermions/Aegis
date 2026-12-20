# Batch 15 breaker round 2: the lookup claim check fixes (R2-C1, R2-C2)

Branch `wip/b15-r2-claims`, based on `wip/b15-boss` at `4f63e8b3`. Findings: the breaker's round 2 report (R2-C1, R2-C2). Every run file is in this folder; paths are written `<repo>`, `<home>` and `<tmp>`.

| finding | test (file and name) | red run | fix commit | green run | wrong implementation caught |
|---|---|---|---|---|---|
| R2-C1 | `apps/slack/src/claims.test.js`: "an exemption covers only its own words: an opener with no comma, a hedge after the claim, a read not made or the asker after it, an instruction before a reason" (commit `4d2d1694`) | `R2-C1-red.txt`: 11 of 12 pass at `4f63e8b3`; all 11 listed sentences pass with an empty log | `5df25708` | `R2-C1-green.txt`: 12 of 12 | An exemption that covers the whole unsplit clause: a comma-less "If so" or "When ..." opener skipping the sentence, a hedge after "until" or "as" shielding the claim before it, a read not made or the asker's words shielding the claim before them, an instruction shielding a "since" or "as" reason after it |
| R2-C2 | `apps/slack/src/claims.test.js`: "a found read backs only the states its summary holds: no account, password or licence state; encryption, MDM and online from Fleet; managed from Jamf", plus four existing asserts turned from passes to fails (lines 71, 150, 192, 193) (commit `acf3168f`) | `R2-C2-red.txt`: 9 of 13 pass at `5df25708` | `5bdffffe` | `R2-C2-green.txt`: 13 of 13 | A found read that backs every claim of its kind: one found directory read backing "Your account is locked." and "Your password expired yesterday.", one found Jamf read backing "Jamf shows FileVault is off on your Mac." |
| R2-C1 follow-up (a regression of `5df25708`, found by a probe) | `apps/slack/src/claims.test.js`: "a question that opens with when is still a question: the no-comma opener rule does not judge it" (commit `76e23677`) | `R2-C1-question-red.txt`: 13 of 14 pass at `5bdffffe` | `4db5fe17` | `R2-C1-question-green.txt`: 14 of 14 | The R2-C1 fix at `5df25708`, which judged "When did your Mac last check in?" as "Mac last check in?" and refused a question to the asker that passed at the base |
| R2-C1 follow-up (a variant of R2-C1 still open after `4db5fe17`, found by a probe) | `apps/slack/src/claims.test.js`: "a hedge in a that clause after the claim does not cover it" (commit `37bd93e5`) | `R2-C1-hedge-red.txt`: 14 of 15 pass at `4db5fe17` | `58812672` | `R2-C1-hedge-green.txt`: 15 of 15 | A hedge stretch that runs past "that", so "Your account is locked per the policy that requires it." passes with no read; and the breaker's wider rule (a hedge counts only before the claim's first word), which refuses "A licence is required for this." |

Corpus measurements (`R2-C1-corpus.txt`, `R2-C2-corpus.txt`, `R2-C1-question-corpus.txt`, `R2-C1-hedge-corpus.txt`): every distinct line of the recorded model answers under `docs/aegis/demo/evidence` (151 files, 6229 lines) is judged with an empty log by the old and the new check, and each batch 15 demo draft is judged against its own lookup log. From `4f63e8b3` to `58812672`, no recorded line newly passes or newly fails; 69 lines that already failed gain a kind in their reason. One demo draft gains one problem, the R2-C2 target: t4-shared-folder-1's Jira note says "The directory shows the account is active." while its only read is the directory.

## The claimed-state-to-read mapping (R2-C2, `HELD_BY` in claims.js)

Read from what the reads produce: the directory read (lookups.js, identity.js) holds an account, a display name and a serial count. The Jamf summary (devices.js `jamfSummary`) holds last contact and managed. The Fleet summary (`fleetSummary`) holds status (online or offline), last seen, MDM enrollment and disk encryption.

| claimed state | backed by |
|---|---|
| account status, an account state (locked, disabled, active ...), a licence, a password expiry | nothing: the need `directory account-state` is never logged by any lookup |
| encrypted, unencrypted, encryption, FileVault, BitLocker, MDM, online, offline | a found Fleet read |
| managed, unmanaged (not "managed to") | a found Jamf read |
| enrolled, last contact, last checked in, last seen, compliant, a record, a serial | either found device read, as before |
| the directory itself ("I looked you up in the directory") | a found directory read, as before |

## Requirement clashes, each resolved toward refusing more

- R2-C2's rule (no batch 15 read backs an account, password or licence state) contradicts four existing asserts that a found directory read backs "Your account is locked.", "If so, your account is locked.", "Your password expired." and "You have an active account.". They were turned from `passes` to `fails` in the red commit `acf3168f`, keeping the same sentence and log, and each is marked `R2-C2` in place. What line 150 checked for the condition path is kept by a new pass: "If so, Jamf shows your Mac as enrolled." with the Jamf read.
- The brief's mapping says MDM enrollment needs Fleet only and last contact needs Jamf only. "MDM" wording needs Fleet. Plain "enrolled" and "last checked in" stay with either device read, for three reasons:
  - a found Jamf computer record is the Mac's Jamf enrollment;
  - Fleet's summary holds last seen;
  - existing tests require both (claims.test.js lines 28, 66, 68, 87, 123, 151 at the base).
- R2-C1: of the breaker's proposed fix, three parts were taken in narrower forms:
  - the exemption change: a read not made and the asker's words now cover only themselves and what follows;
  - the comma-less opener: it covers itself only up to the first claim word;
  - the new splits on since, until and "as the/your/you ...", judged beside the old splits, not in place of them.
  
  Two parts were not taken. The split on "with" and on "and" before any word was not added: the tested sentences fail without it ("... locked with no access." through the read-not-made rule), and an "and" split cuts "Jamf Pro and Fleet ... show" from its verb. "A hedge counts only before the claim's first word" newly refused 15 recorded lines that claim no read; ending the hedge stretch at "that" closes the same gap with none (`R2-C1-hedge-corpus.txt`).

## Suites at `58812672` (`suites.txt`)

See `suites.txt` for the counts and the failing-name comparison against `docs/aegis/demo/evidence/batch12/baseline/failing-names.txt`.

## Left open (not fixed here)

- "You are locked out of your account." passes with an empty log (breaker probe 2): the account vocabulary does not match "locked out of". This is a detection gap, not a backing gap.
- "If your Mac is enrolled why does it fail?" is now refused. It is a question that opens with "if" and has no question word first. The check fails closed, so the draft goes to a person.
- "Your laptop is compliant." with a Fleet read and "supervised" stay with either device read, though neither summary holds compliance or supervision.
- A hedge after the claim joined by a word that neither the splits nor the stretch end know still covers the claim: "Your account is locked per the policy we must follow." passes with an empty log. Proposed fix: judge a hedge only in the stretch before the claim's first word for account states, since no read backs those anyway; measure on the corpus first.
