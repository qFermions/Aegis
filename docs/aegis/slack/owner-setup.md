# Setting up the Aegis Slack front door

This page is for the owner, a person who does not write code. Steps 1 to 3 try the front door on this computer with no
Slack and no token. Steps 4 to 15 set it up in a real Slack workspace made for testing, never a customer's: a person
does every one of those steps, never Aegis. Each step names the page it comes from and when that page was read; the
Slack pages were fetched on 2026-12-13 and nothing on Slack's screens was clicked to check them.

What the front door does: a person asks for IT help in a help channel, and the app drafts two texts, a reply to that
person and a note for the IT team. Both wait in an outbox on your computer until a person approves them; only then are
they posted. Aegis advises; people act. The app never changes anything in a tenant and posts nothing a person did not
approve (the auto-post switch at the end of this page is off and stays off).

## Try it with no Slack and no token

1. In the Aegis folder, double-click `Start Aegis Slack.command` (on Windows, `Start Aegis Slack.cmd`). A window opens
   and checks for Node.js 24 or newer (if it is missing it tells you to install it from https://nodejs.org). The first
   time, it asks before it installs the app's Slack library (type y). Then it starts a fake Slack and the demo company
   (an invented one, people Ash to Rowan) on this computer only, and opens the review page in your browser. Each message
   starts a real Aegis session through the claude command line tool, so that tool must be installed and logged in; if
   it is not, each draft says "No model answer". To see the steps without any model, open Terminal in the Aegis folder
   and run `./"Start Aegis Slack.command" --fake-session`: the page then says "Simulated sessions" and every draft is
   the same fixed text.
   Source: this repository's `Start Aegis Slack.command`, `Start Aegis Slack.cmd` and `apps/slack/src/launch.js`, read 2026-12-13.
2. On the review page, pick who is asking, leave "A new thread", type their message (for example "hey, my files are
   being weird again") and press "Send as this person". A real session takes a minute or more: press "Reload this page"
   until the draft shows. Each draft shows the reply to the asker, the IT note, the lookups the app ran, the reply
   contract's checks by letter (a to f, each passed, failed or not run) and the problems. Read the problems first. A
   reply in the same thread by the person who started it gets a new draft; a reply by anyone else is kept but not
   drafted.
   Sources: `apps/slack/src/page.js` and `docs/aegis/slack/reply-contract.md` in this repository, read 2026-12-13.
3. To approve, type your name (it goes into the draft's history) and press "Approve"; a change you made in a text box is
   saved as an edit first. Then press "Post to the fake Slack": the reply goes into the thread and the IT note to the IT
   channel of the fake Slack, shown under "What the fake Slack received". "Reject" stops a draft for good. To stop,
   press Control and C in the window from step 1, or close it. The page names the folder that holds the threads and
   drafts: it holds what you typed, so delete it when you are done.
   Sources: `apps/slack/src/page.js` and `apps/slack/src/review.js` in this repository, read 2026-12-13.

## A real test workspace (a person does these steps, never Aegis)

You need a Slack workspace you own for testing, where you may install apps, with a help channel (public) and an IT
channel. The app asks Slack for the permissions in "What the app asks Slack for" below, and nothing else.

4. Open https://api.slack.com/apps?new_app=1 and choose to create the app from a manifest (a file that describes the
   app to Slack, so you do not click through every setting).
   Source: https://docs.slack.dev/app-manifests/configuring-apps-with-app-manifests, fetched 2026-12-13.
5. Pick your test workspace, paste the whole of `apps/slack/manifest.yml` from this repository, and click Next. Check
   the summary (the name "Aegis help desk (test)", the permissions listed below, Socket Mode on), then click Create.
   Source: https://docs.slack.dev/app-manifests/configuring-apps-with-app-manifests, fetched 2026-12-13.
6. In the app's settings, open Socket Mode and check that its switch is on (the manifest turns it on). Socket Mode
   means the app connects out to Slack from your computer, so it needs no public web address.
   Source: https://docs.slack.dev/apis/events-api/using-socket-mode, fetched 2026-12-13.
7. Open Basic Information, then App-Level Tokens, and generate a token with the scope `connections:write`. It starts
   with `xapp-`. Put it straight into your secret store (step 10), nowhere else.
   Sources: https://docs.slack.dev/authentication/tokens and https://docs.slack.dev/reference/scopes/connections.write, fetched 2026-12-13.
8. Open OAuth & Permissions and click Install to Workspace, then Allow. If your workspace requires app approval, a
   Workspace Owner approves the app first.
   Sources: https://docs.slack.dev/app-management/quickstart-app-settings and https://slack.com/help/articles/202035138, fetched 2026-12-13.
9. On OAuth & Permissions, under OAuth Tokens, copy the bot token. It starts with `xoxb-`. Not checked: the exact label
   Slack shows next to it today.
   Sources: https://docs.slack.dev/app-management/quickstart-app-settings and https://docs.slack.dev/authentication/tokens, fetched 2026-12-13.
10. Keep both tokens in your Mac's Keychain (or your own password manager), never in a file in this repository, a
    config file, a chat or a ticket. Each command below asks for the value, so it never shows on screen; paste the
    `xoxb-` token at the first and the `xapp-` token at the second:
    `security add-generic-password -a "$USER" -s aegis-slack-bot-token -w`
    `security add-generic-password -a "$USER" -s aegis-slack-app-token -w`
    If a token is ever seen by someone else, revoke it in the app's settings and make a new one.
    Source: https://docs.slack.dev/authentication/tokens, fetched 2026-12-13 (the Keychain commands are macOS's own security tool and were not checked against Apple's pages).
11. In Slack, in each help channel, type `/invite @aegis-helpdesk`. The app receives messages only from channels it
    was added to.
    Source: https://docs.slack.dev/app-management/quickstart-app-settings, fetched 2026-12-13.
12. Do the same in the IT channel. The app can post only where it is a member; elsewhere Slack answers `not_in_channel`.
    Source: https://docs.slack.dev/reference/methods/chat.postMessage, fetched 2026-12-13.
13. Leave token rotation off (the manifest sets it off). Once it is turned on it cannot be turned off again.
    Source: https://docs.slack.dev/authentication/tokens, fetched 2026-12-13.
14. Make a folder outside this repository, for example `~/aegis-slack/`, which you can write to (the record of what was sent
    is kept in it, beside the state folder), holding an empty `state/` folder, a `guides/`
    folder for your own how-to pages (it may stay empty), a `directory.json` file holding `{}`, and a `config.json`
    like the one under "The config file" below, with your workspace id (the part starting with T in the address
    `https://app.slack.com/client/T.../C...` when Slack is open in a browser) and the two channel ids (the part
    starting with C while that channel is open). Then start the app from the repository folder:
    `SLACK_BOT_TOKEN="$(security find-generic-password -a "$USER" -s aegis-slack-bot-token -w)" SLACK_APP_TOKEN="$(security find-generic-password -a "$USER" -s aegis-slack-app-token -w)" node apps/slack/src/main.js --config ~/aegis-slack/config.json`
    Leave that window open, and ask a test question in the help channel.
    Sources: `apps/slack/src/main.js` and `apps/slack/src/config.js` in this repository, read 2026-12-13, and https://slack.com/help/articles/221769328-Locate-your-Slack-URL-or-ID, read 2026-11-20 for the earlier version of this page and not fetched again.
15. In a second window, from the repository folder, list, read, approve and post drafts (each command takes
    `--config ~/aegis-slack/config.json`): `node apps/slack/src/review.js list`, then `show <draft id>`, then
    `approve <draft id> --by "<your name>" --code <review code>` or `reject <draft id> --by "<your name>"`. The review
    code is in the first row of `show`: it names the texts and the channels you read, so an approval is refused when
    any of them changed since; read the draft again and use the new code. To change a text, write your version into a
    file and run `edit <draft id> --by "<your name>" --code <review code> --reply <file>` (or `--note <file>`); an
    edited draft goes back to waiting and needs approving again. To post an approved draft, give `review.js post <draft id>` the bot token the same way as
    in step 14 (`SLACK_BOT_TOKEN="$(security find-generic-password -a "$USER" -s aegis-slack-bot-token -w)"` before
    the command). Exit 0 means both texts were posted. Exit 2 means one was not, or may or may not be in Slack: the
    message says which and what to run. When it may be there, look in Slack first, then run
    `reconcile <draft id> --by "<your name>" --message reply --attempt <n>` (or `note`) with `--result found --ts <the
    message's link>` or `--result missing`; the next `post` sends only what is missing. The attempt number is in the
    message and in `show`: when it is not the one you looked for, somebody tried again since, so look again. An IT note
    you posted by hand is recorded with `--message note --result found` too. After you restore the state folder from a
    backup, run `restored --by "<your name>"` before anything else: it prints one line for each message to look for, and
    what was approved before the restore is read and approved again. Look for an IT note in every IT channel the
    customer has had since the backup, as the files here may name only the newest. Keep the file `<state folder>.sends.jsonl` beside
    the state folder: it is the record of what was sent.
    Source: `apps/slack/src/review.js` in this repository, read 2026-12-23.

## What the app asks Slack for

This is the one place on this page where the manifest's permissions are listed; a test reads these two lines and
compares them with `apps/slack/manifest.yml`.

- Bot scopes: `channels:history`, `chat:write`, `files:read`
- Bot events: `message.channels`

What each is for, in the order above: receiving the messages people post in the public help channels the app was
invited to; posting the approved reply in the asker's thread and the IT note in the IT channel; downloading an image a
person attaches, with the bot token sent only to Slack's own https file addresses. The one event is a message posted in
a public channel the app is a member of. The app-level token of step 7 has its own scope, `connections:write`, for the
Socket Mode connection. A private help channel would need the scope `groups:history` and the event `message.groups`
added to the manifest before step 4. A scope added later means installing the app again.

Sources: https://docs.slack.dev/reference/scopes/channels.history, https://docs.slack.dev/reference/scopes/chat.write,
https://docs.slack.dev/reference/scopes/files.read, https://docs.slack.dev/messaging/working-with-files, Slack's
reference page for the bot event above (on docs.slack.dev, under reference, events; its address holds the event's name,
so it is not written out here), https://docs.slack.dev/reference/events/message.groups and
https://docs.slack.dev/reference/app-manifest, all fetched 2026-12-13.

## The config file

No token goes in this file. `"devices"` stays `null`: no Jamf or Fleet is read in a test workspace. The app refuses a
state folder inside this repository.

```
{
  "stateDir": "/Users/<you>/aegis-slack/state",
  "autoPost": false,
  "customers": [
    {
      "id": "test",
      "teamId": "T0YOURTEAM",
      "helpChannels": ["C0YOURHELP"],
      "itChannel": "C0YOURIT",
      "guidesDir": "/Users/<you>/aegis-slack/guides",
      "directory": { "kind": "fake", "file": "/Users/<you>/aegis-slack/directory.json" },
      "devices": { "jamf": null, "fleet": null }
    }
  ]
}
```

A customer that gives Aegis its guides and nothing else says so with `"guidesOnly": true`, and has no `"directory"` and no
`"devices"`. Aegis then looks nothing up, and says that in every IT note. A question its search finds no guide page for gets
a draft that hands it to a person. The app refuses a customer that says `"guidesOnly": true` and also has a directory or
devices, and any customer written out in the config with a field it does not know, such as a misspelled one. It does not
yet check the fields of a company folder's `company.json` that way.

Aegis reads guide pages that end in `.md`, `.markdown` or `.txt`, up to 256 KB each, as text; a PDF or Word file is not
read. A page it could not read is named on each draft.

```
{
  "id": "test",
  "teamId": "T0YOURTEAM",
  "helpChannels": ["C0YOURHELP"],
  "itChannel": "C0YOURIT",
  "guidesDir": "/Users/<you>/aegis-slack/guides",
  "guidesOnly": true
}
```

Each real message runs a full Aegis session: a minute or more, and between 0.33 and 0.73 US dollars API-equivalent per
message across the 8 sessions of the batch 15 demo.

## Stopping it

- To stop the app: press Control and C in the window from step 14.
- To take away its access to the workspace: remove the app from the test workspace, or revoke its tokens, in the app's
  settings at https://api.slack.com/apps.
- To remove what it kept: delete `~/aegis-slack/state/`.

## The auto-post switch stays off

Setting `"autoPost": true` in the config does not turn it on. The app refuses to start with it unless
`config/charter.json` in this repository says the owner allowed it. Today it says no:

```
"slack_auto_post": { "owner_allowed": false, "decided_by": null, "decided_on": null, ... }
```

What the edit would mean: changing `owner_allowed` to `true`, naming one test workspace in `workspace` (its team id),
and filling `decided_by` (your name) and `decided_on` (the date) lets the app post every draft whose checks found no
problem, for a customer in that one workspace, in the asker's thread and the IT channel, with no person reading it
first. A draft with a problem, or of any other workspace, still waits. The exact line, and how to turn it off, are in
`charter-decision.md` beside this page. You would be accountable for every text it posts that
way. The change is a commit to this repository, so it is reviewed like any other change. For the first test, leave it
as it is.

## What this page did not check

- No Slack step was carried out: the screens and button names come from Slack's pages, fetched 2026-12-13, and Slack
  may rename them. Where a page and the screen differ, follow the screen.
- The exact label of the bot token on OAuth & Permissions (step 9).
- Whether Slack sends the attached files with the message event: the event's sample in Slack's reference shows no
  files field. The app reads them when they are there.
- The Windows file (`Start Aegis Slack.cmd`) was written but never run on Windows.
- Two Slack pages did not cover these steps: https://docs.slack.dev/quickstart and
  https://docs.slack.dev/tools/bolt-js/getting-started (they use Slack's command line tool, not the settings pages).
