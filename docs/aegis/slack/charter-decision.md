# The auto-post switch: your decision

Whether the Slack front door may post a draft that no person approved is the owner's decision. Aegis never sets it. In
the committed `config/charter.json` the answer is no, and every draft waits in the outbox for a person.

## The line

To allow it in one test workspace and nowhere else, replace the `slack_auto_post` entry in `config/charter.json` with
this line:

```
"slack_auto_post": { "owner_allowed": true, "workspace": "T0TESTWS1", "decided_by": "[OWNER_NAME]", "decided_on": "[YYYY-MM-DD]", "note": "Auto-post allowed in the one test workspace named here, nowhere else." }
```

Change three values before you save it:

- `workspace`: the team id of your test workspace, the same value as that customer's `teamId` in the app's config
  file. `T0TESTWS1` is made up. Exactly one id, capital letters and digits: a list, a `*` or a lower-case id refuses.
- `decided_by`: your name.
- `decided_on`: the day you decide, written like `2026-12-13`.

Copied unchanged, the line is refused (`[YYYY-MM-DD]` is not a date). The charter alone does not post anything. The
app's own config file must also say `"autoPost": true` and list only that workspace's customer. With any other
customer in it, the app refuses to start. Restart the app after the change, because it reads its config file only when
it starts.

## What it allows

A draft whose checks found no problem, for a customer whose team id is exactly that workspace, is posted without a
person approving it first: the reply in the asker's thread, the IT note in the IT channel. You are accountable for
every text it posts that way.

## What stays a person's step

- Every draft with a problem: it waits in the outbox.
- Every other workspace: refused when the app starts, and again before every post.
- Edits: an auto post sends the draft as written. Editing, approving and posting a draft that waits (`review.js`) is
  done by a person.
- Clearing a held post: after a post that may have reached Slack, a person looks in the thread and runs `review.js clear`.
- Installing the app and making its tokens (`owner-setup.md`).
- The switch itself: this line, and `autoPost` in the app's config.

## How to turn it off

Set `owner_allowed` to `false`, or remove the `slack_auto_post` entry. Also set `"autoPost": false` in the app's config,
then restart the app. With `autoPost` still true, the restart is refused while the charter says no.

Does a running app notice before the restart? Yes, for posting. The app reads `config/charter.json` again before every
auto post, so nothing more is auto-posted from the next draft on, and that draft waits for a person. A post already on
its way to Slack when you save the file finishes. The app reads its own config file (`autoPost`, the customers) only
when it starts.

## The tests that prove the refusal without the line

Run `node --test apps/slack/src/*.test.js` and `node apps/slack/e2e/e2e.js`.

- `apps/slack/src/charter.test.js`: "the committed charter is an open owner decision: auto-posting is refused"; "the
  committed charter refuses every team asked about, and postDraft with its default root posts nothing"; "refused:
  owner_allowed true and decided, but no workspace field, whatever team is asked about"; "refused: a workspace that is
  not one Slack team id"; "scoped: allowed only for the team the charter names; another team, or no team, is refused".
- `apps/slack/src/post.test.js`: "auto: a draft of a customer in another team is refused at post time, and nothing is
  posted"; "auto: refused with the charter false or missing, and for a draft with problems; allowed by a charter that
  allows it".
- `apps/slack/src/app.test.js`: "the auto-post switch: createApp throws AutoPostRefused first, with the charter false,
  missing, unreadable or unsigned"; "the auto-post switch: createApp refuses to start when any customer's team is not
  the charter's workspace"; "auto-post takes the post lock, keeps it after a failure that may have reached Slack, and
  is never labelled a person's" (its last part: a charter withdrawn while the app runs, nothing posted).
- `apps/slack/src/main.test.js`: "checks the charter first: with autoPost on and the charter refusing,
  AutoPostRefused whatever the tokens"; "with autoPost on, a customer whose team is not the charter's workspace stops
  the start before any receiver".
- `apps/slack/e2e/e2e.js`: the three checks named "switch, refused: ...".

Not checked: the line has been tried only in test copies of the charter in temporary folders, never in
`config/charter.json` itself, and never against a real Slack workspace.
