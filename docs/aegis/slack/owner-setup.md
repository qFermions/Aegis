# Setting up the Aegis Slack front door in a test workspace

This page is for the owner, step by step, for a person who does not write code. Nothing here has been done yet: no Slack
app exists, no token was made, nothing was installed. Follow it later, in a Slack workspace made for testing, never in
a customer's workspace.

## What the app does, and what it never does

- A person asks for IT help in a help channel. The app drafts two texts: a reply to that person, and a note for the IT
  team. Both wait in a local outbox on your machine.
- You read each draft, change it if you want, approve it, and post it with `review.js`. Only then does Slack see it:
  the reply in the asker's thread, the IT note in the IT channel.
- Aegis advises; people act. The app never changes anything in a tenant, and it posts nothing a person did not approve.
  The one exception is the auto-post switch at the end of this page, which is off and stays off until you change it.

## Before you start

- A Slack workspace you own for testing, where you can install apps.
- This repository on your Mac, with Node 24, and the app's one library installed once (run from the repository folder):
  `npm ci --ignore-scripts --prefix apps/slack`
- Two channels in the test workspace: a help channel where people ask, and a private IT channel for the notes.

## Step 1: create the app from the manifest

The manifest is a file that describes the app to Slack, so you do not have to click through every setting. It is
`apps/slack/manifest.yml` in this repository.

1. Open https://api.slack.com/apps and click "Create New App".
2. Choose to create it from a manifest. Pick your test workspace, paste the whole of `apps/slack/manifest.yml`, and click
   "Next".
3. Check the summary (the name "Aegis help desk (test)", the three bot permissions below, Socket Mode on), then click
   "Create".

Source: https://docs.slack.dev/app-manifests/configuring-apps-with-app-manifests

### What the app asks for, and why

| Permission (scope) | Kind | Why the app needs it |
|---|---|---|
| `channels:history` | bot | To receive the messages people post in the help channel (the `message.channels` event needs it). It only sees public channels it was invited to. |
| `chat:write` | bot | To post the reply and the IT note, and only when you post an approved draft. |
| `files:read` | bot | To download a screenshot a person attaches, so the draft can take it into account. |
| `connections:write` | app-level token | To open the Socket Mode connection from your machine to Slack (step 2). |

The one event it listens to is `message.channels`: a message posted in a public channel the app is a member of.

It does not ask to post in channels it was not invited to (`chat:write.public`), to read people's profiles, or to read
private channels. If your help channel is private, add the scope `groups:history` and the event `message.groups` to the
manifest before step 1.

Sources: https://docs.slack.dev/reference/events/message.channels,
https://docs.slack.dev/reference/events/message.groups, https://docs.slack.dev/reference/methods/chat.postMessage,
https://docs.slack.dev/messaging/working-with-files, https://docs.slack.dev/reference/scopes/files.read,
https://docs.slack.dev/reference/scopes/connections.write

## Step 2: make the app-level token (Socket Mode)

Socket Mode means the app connects out to Slack from your machine, so you need no public web address. The manifest
already turns it on (`socket_mode_enabled: true`; in the app settings it is the "Enable Socket Mode" switch under
"Socket Mode").

1. In the app's settings, open "Basic Information" and scroll to "App-Level Tokens".
2. Click "Generate Token and Scopes", give it a name, add the scope `connections:write`, and generate it.
3. The token starts with `xapp-`. Do not paste it anywhere yet: step 4 says where it goes.

Sources: https://docs.slack.dev/apis/events-api/using-socket-mode, https://docs.slack.dev/authentication/tokens,
https://docs.slack.dev/tools/bolt-js/building-an-app

## Step 3: install the app and copy the bot token

1. In the app's settings, open "OAuth & Permissions" (or "Install App") and click the install button for your
   workspace. Slack shows the three bot permissions; allow them.
2. The page then shows the bot token ("Bot User OAuth Token"; older pages call it "Bot User OAuth Access Token"). It
   starts with `xoxb-`.

Source: https://docs.slack.dev/tools/bolt-js/building-an-app

## Step 4: keep both tokens in your own secret store

The tokens are keys to your workspace. They go in your Mac's Keychain (or your own password manager), never in a file
in this repository, never in the config file of step 6, never in a chat or a ticket. Slack's own advice is the same:
never put them in source code or a repository.

On a Mac, store each one once. Each command asks for the value, so it never shows on screen or in your shell history:

```
security add-generic-password -a "$USER" -s aegis-slack-bot-token -w
security add-generic-password -a "$USER" -s aegis-slack-app-token -w
```

Paste the `xoxb-` token at the first prompt and the `xapp-` token at the second.

If a token is ever seen by someone else, revoke it in the app's settings (or with Slack's `auth.revoke`) and make a new
one.

Source: https://docs.slack.dev/authentication/best-practices-for-security

## Step 5: invite the app to both channels

In Slack, in the help channel and then in the IT channel, type `/invite @aegis-helpdesk`. The app only receives
messages from channels it was added to, and it can only post where it is a member.

Source: https://docs.slack.dev/tools/bolt-js/building-an-app ("So long as your bot user has been added to the
conversation")

## Step 6: the local config file, outside the repository

The app needs three ids. Open Slack in a web browser: the address reads `https://app.slack.com/client/T.../C...`. The
part starting with `T` is the workspace id (Slack calls it the team id). Open the help channel and the IT channel in
turn: the part starting with `C` is the channel you have open.

Source: https://slack.com/help/articles/221769328-Locate-your-Slack-URL-or-ID (it names the `T` part; reading the
`C` part as the open channel's id is this page's own reading of that address).

Make a folder outside this repository, for example `~/aegis-slack/`, with three things in it:

- `state/`: an empty folder. The app keeps each thread and each draft here. It holds what people wrote, so keep it
  private and delete it when the test ends. The app refuses a state folder inside this repository.
- `guides/`: a folder for your own how-to pages (`.md` or `.txt`). The app quotes the best matching page in a draft.
  It may stay empty.
- `directory.json`: a file holding `{}`. It is the test stand-in for your staff directory: empty means "no person
  found". Only this test kind of directory exists so far.

Then `~/aegis-slack/config.json`, with your ids in place of the capitals and your real home folder path:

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

No token goes in this file. `"devices"` stays `null`: no Jamf or Fleet is read in a test workspace.

## Step 7: start it

From the repository folder:

```
SLACK_BOT_TOKEN="$(security find-generic-password -a "$USER" -s aegis-slack-bot-token -w)" \
SLACK_APP_TOKEN="$(security find-generic-password -a "$USER" -s aegis-slack-app-token -w)" \
node apps/slack/src/main.js --config ~/aegis-slack/config.json
```

It reads the config, checks the auto-post switch, takes both tokens from the environment, and connects. Leave that
window open: the app runs as long as it does. Then ask a test question in the help channel. Each answer takes a minute
or more, because a full Aegis session runs for every message, and each session costs money (between 0.33 and 0.73 US
dollars API-equivalent per message across the 8 sessions of the batch 15 demo).

## Step 8: read, approve and post drafts

In a second window, from the repository folder (each command needs `--config`):

```
node apps/slack/src/review.js list --config ~/aegis-slack/config.json
node apps/slack/src/review.js show <draft id> --config ~/aegis-slack/config.json
node apps/slack/src/review.js approve <draft id> --by "<your name>" --config ~/aegis-slack/config.json
node apps/slack/src/review.js reject <draft id> --by "<your name>" --config ~/aegis-slack/config.json
```

- `show` prints the reply, the IT note, what the app looked up, and any problems its checks found. Read the problems
  before you approve.
- To change a text, write your version into a file and run
  `node apps/slack/src/review.js edit <draft id> --by "<your name>" --reply <file> --config ~/aegis-slack/config.json`
  (or `--note <file>` for the IT note). An edited draft needs approving again.
- To post an approved draft, give the command the bot token the same way as in step 7:

```
SLACK_BOT_TOKEN="$(security find-generic-password -a "$USER" -s aegis-slack-bot-token -w)" \
node apps/slack/src/review.js post <draft id> --config ~/aegis-slack/config.json
```

It refuses a draft that is not approved. Exit 0 means both texts were posted; exit 2 means the post failed, or the reply
went out and the IT note did not (post the note by hand).

## Stopping it

- To stop the app: press Control and C in the window from step 7. Nothing runs after that.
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

- No step here was carried out: the screens and button names come from Slack's pages listed above, and Slack may have
  renamed them since. Where a page and the screen differ, follow the screen.
- Whether Slack's file links answer directly or redirect: the app refuses to follow a redirect with the token, so an
  image behind a redirect is listed in the draft's problems as not read.
- The exact place of the uninstall and revoke buttons in the app settings: the security page names `auth.revoke`, not
  the buttons.

## Sources (read 2026-11-20)

- https://docs.slack.dev/app-manifests/configuring-apps-with-app-manifests
- https://docs.slack.dev/reference/app-manifest
- https://docs.slack.dev/apis/events-api/using-socket-mode
- https://docs.slack.dev/reference/scopes/connections.write
- https://docs.slack.dev/authentication/tokens
- https://docs.slack.dev/tools/bolt-js/building-an-app
- https://docs.slack.dev/reference/events/message.channels
- https://docs.slack.dev/reference/events/message.groups
- https://docs.slack.dev/reference/methods/chat.postMessage
- https://docs.slack.dev/messaging/working-with-files
- https://docs.slack.dev/reference/scopes/files.read
- https://docs.slack.dev/authentication/best-practices-for-security
- https://slack.com/help/articles/221769328-Locate-your-Slack-URL-or-ID
