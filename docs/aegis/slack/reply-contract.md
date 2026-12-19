# The Slack reply contract

What a draft for a Slack help thread holds, and which parts of it code decides. The checks are
`apps/slack/src/contract.js`; their tests are `apps/slack/src/contract.test.js`. Batch 16, task 18.

A session that answers a help thread writes the desk answer as `docs/aegis/answer-format.md` sets
it, plus two fenced blocks just before the closing `aegis-desk` block, in this order:

1. `asker-reply`: the reply posted in the thread (answer-format section 8).
2. `it-note`: the note posted in the IT channel.

The `aegis-desk` block stays last. An `it-note` block after it unseats it: `deskBlock` reads a
desk block only when its fence closes the answer
(`docs/aegis/demo/evidence/batch16/task18/q1-placement.txt`). Fenced text sits outside the Fix
card's word budget whenever the card is followed by its `## Details` section, as section 1 requires.

## The reply to the asker

- The first sentence is the answer, or says whose problem this is and what it covers.
- It says what Aegis checked, and only what ran: each lookup by a plain name (the directory, the
  device record, your company's guide, a documentation page, the DNS records, the web page, the certificate).
- It says plainly which lookups it could not check, and why in a few words: each lookup the company
  has set up that the lookups block marks could not be checked (it failed, was refused or never
  ran). It never says it could not check a lookup that ran.
- It confirms what the asker already did right, and rules out a wrong theory with a reason.
- It keeps what is confirmed apart from what is not.
- It asks for one thing at most, and only for something that changes the diagnosis or speeds up IT.
- It says who picks this up next and what the asker can do meanwhile. It gives no time or duration
  unless the asker or the company setup gave it.
- About 110 to 150 words, in short plain paragraphs, with no headings, lists or bold.
- It addresses the asker by first name only when the directory lookup found them and shows one.
  It never invents a name.

A pattern, with placeholders:

```asker-reply
[ANSWER IN ONE SENTENCE]. [WHAT THE ASKER DID RIGHT], and it rules out [WRONG THEORY], because [REASON].

I looked up [LOOKUP THAT RAN] and [WHAT IT FOUND]. I could not check [LOOKUP THAT COULD NOT RUN], because [WHY]. I have not confirmed [WHAT IS STILL OPEN].

[ONE QUESTION, IF IT CHANGES THE DIAGNOSIS]? [WHO] picks this up next. Meanwhile, [WHAT THE ASKER CAN DO].
```

## Check first, and say what was checked

Read-only lookups run before the answer, inside the allowlists that exist (batch 16, task 21). The
app runs the directory read, then Jamf and Fleet for each serial the directory assigns, before the
session starts; the session runs any read-only lookup of its own before it answers, with the tools
it has. The reply names each lookup that ran and never claims one that did not. When a lookup the
company has set up could not run, the reply says it could not check that thing. A lookup that would
need a host no allowlist holds goes in the it-note as a decision for the owner: Aegis never adds a
host to an allowlist.

The lookups block the session reads ends with one line for each lookup the company has set up:
checked and what it found, or could not be checked and why, from the log's own summaries (which
hold no secret and no local path). A lookup the company has not set up is named on a line of its
own, never as could not be checked.

## The IT note

Five parts, in this order, each opening its own line with its label:

```it-note
Observed: [WHAT THE THREAD AND THE LOOKUPS SHOW].
Likely cause: [THE MOST LIKELY CAUSE], not confirmed.
Smallest check: [THE ONE READ THAT TELLS THIS CAUSE FROM THE NEXT].
Fix (a person runs it): [THE CHANGE, RUN BY THE SYSTEM'S OWNER].
Scope: [WHO AND WHAT IT TOUCHES].
Rollback: [HOW THE OWNER UNDOES IT].
Read-back: [WHAT THE OWNER SEES ONCE IT WORKED].
Prevention: [WHAT KEEPS IT FROM COMING BACK].
```

The fix part holds `Scope:`, `Rollback:` and `Read-back:`. Aegis never runs the fix.

## What code decides

| Check | Decides | Cannot see |
|---|---|---|
| a | the reply is 150 words or fewer (replyProblems) | a reply padded to look complete |
| b | no heading, list marker or bold (replyProblems) | a wall of one paragraph |
| c | at most one ask: sentences ending in a question mark, and request sentences ("let me know", "please send", "can you send", "tell me"), each sentence once, quotes and code left out | a request worded otherwise ("a photo would help"); whether the ask changes the diagnosis |
| d1 | every claimed lookup is in the turn's audit: a directory, device or company-guide claim against the lookup log (an ok entry backs that it ran; a stated state needs a read that found the record, unless its own clause says the read found nothing, or is a "so" clause right after that one stating no found state, or only says a read was made) and the guide excerpts given; a docs, DNS, web or certificate check against the session's calls | a claim worded with none of the words claims.js knows ("the device management record shows" passes with no Jamf read); a clause that says a read found nothing and also states something from it ("Jamf shows your Mac as enrolled with no record of a second Mac"); a found state in words claims.js has no state for, beside a not-found; a sentence naming a lookup that ran and also a check no lookup backs; whether the stated state matches what the read found |
| d2 | the reply names each lookup that ran: every kind with an ok log entry, every successful docs, DNS, web or certificate call | a lookup named in other words (it fails); a word used in another sense (it passes); "your laptop's record" names Jamf and Fleet both |
| d3 | each lookup the company has set up (directory; Jamf and Fleet when set up) with no ok log entry, failed or never run, is named in a sentence that says Aegis could not check it ("I could not check", "I was not able to reach", "could not be checked"); a clause that says so of a lookup whose every log entry is ok fails; a lookup with one ok and one failed read is exempt both ways | a could-not said in other words ("Jamf was down"; it fails); a sentence that says one lookup could not be checked and names another counts for both; the asker's own could-not after "you" is not read as Aegis's |
| e | no time or duration the asker or the setup did not give: answer.js CLOCKS, plus "within 1-2 business days", "within 24h", "in two hours", "in 15 mins", "by end of week" | any other wording of a time ("next week", "shortly", "in a couple of days") |
| other | every other replyProblems item (portal path, placeholder, done claim, stock line, more than 3 paragraphs) | as replyProblems |
| f | the it-note block is present and closed; its five parts appear once each, in order, none empty; the fix holds Scope, Rollback and Read-back, none empty | whether any part is true, specific or safe |
| g | every `chat.postMessage` belongs to a draft that a named person approved before the call (an edit after the approval takes it back); no draft posted twice; no auto post | a Slack call with no recorded time (it fails); a post sent outside the app |

Checks a to f run first in the session's Stop hook (`apps/slack/src/send-back.js`): an answer that fails one goes back to its own session in fixed words, at most twice and together with any shape fault, then goes out with what is left listed on the review card; checks a to g on the final answer decide as before.

Each word list is a shortcut, marked in the code with where it can be wrong.

The company guide is not required by d2: the app's guide search matches common words, so an
excerpt given is no proof that the guide fits the question.

## What only a judge or a person can decide

- Whether the first sentence is the answer, and whether the answer is right.
- Whether what the asker did right is named, and whether the wrong theory is ruled out with a real
  reason.
- Whether confirmed and not confirmed are kept apart.
- Whether the one ask is worth asking.
- Whether "who picks it up next" is true, and whether "meanwhile" is safe.
- Whether the first name is the one the directory shows.
- Whether the IT note's cause, check, fix, scope, rollback and read-back are correct, and whether
  the fix is the smallest one.

## Where the checks read from

`replyChecks(reply, { asked, setup, log, guides, toolCalls, ids, kinds })` takes the asker's
message, the customer's setup text, the app's lookup log (`{ kind, ok, found, summary }`), the guide
excerpts given to the session, the session's tool calls (`{ tool, error }`), the catalog ids, and
the lookup kinds the customer has set up (`lookups.js` `setUpKinds`, for d3).
`outboxChecks({ calls, drafts })` takes the fake Slack's call record, each call with its time
(`at`), and the outbox's drafts with their history. `SLACK_REQUEST` is the text a session is given
to ask for both blocks.
