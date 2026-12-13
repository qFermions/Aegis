# Scout report: Slack setup for a non-coder (Opus, medium; pages fetched 2026-12-13; nothing edited or created)

Steps (each with its source page):
1. Open https://api.slack.com/apps?new_app=1, choose to create the app from a manifest. Source: https://docs.slack.dev/app-manifests/configuring-apps-with-app-manifests
2. Paste the manifest (YAML accepted), pick the test workspace, Next, review the summary, Create. Source: same page.
3. Settings > Socket Mode: check the switch is on (the manifest's socket_mode_enabled: true should have turned it on); Socket Mode works only for apps with granular permissions. Source: https://docs.slack.dev/apis/events-api/using-socket-mode
4. Basic Information > App-Level Tokens: generate a token with scope connections:write; keep it in the secret store only. Sources: https://docs.slack.dev/authentication/tokens and https://docs.slack.dev/reference/scopes/connections.write
5. OAuth & Permissions > Install to Workspace. Source: https://docs.slack.dev/app-management/quickstart-app-settings
6. On the permissions screen, Allow; where the workspace requires app approval, a Workspace Owner approves first. Sources: same page and https://slack.com/help/articles/202035138
7. OAuth & Permissions > OAuth Tokens: copy the bot token into the secret store. Sources: quickstart-app-settings and the tokens page.
8. In each help channel: /invite @aegis-helpdesk. Source: quickstart-app-settings.
9. Same in the IT channel; posting needs membership (otherwise not_in_channel). Source: https://docs.slack.dev/reference/methods/chat.postMessage
10. Leave token rotation off (once on it may not be turned off). Source: the tokens page.

Scopes and events in apps/slack/manifest.yml:
- channels:history (bot): current, https://docs.slack.dev/reference/scopes/channels.history ; receive help-channel messages.
- chat:write (bot): current, https://docs.slack.dev/reference/scopes/chat.write ; thread replies and the IT note; bot must be a channel member.
- files:read (bot): current, https://docs.slack.dev/reference/scopes/files.read ; image downloads; send the bot token only to Slack-hosted https file hosts (https://docs.slack.dev/messaging/working-with-files).
- message.channels (event): current, https://docs.slack.dev/reference/events/message.channels ; needs channels:history. Unverified: the sample payload shows no files field.
- connections:write: app-level token scope, correctly not in the manifest.
- private help channels would need message.groups and groups:history (https://docs.slack.dev/reference/events/message.groups); not in the manifest, as its comment says.
Nothing missing, deprecated or renamed for what the app does; _metadata is optional.

Also for the setup page: rate limit change of 2025-05-29 for non-Marketplace commercial apps on conversations.history and conversations.replies (internal apps exempt; this app calls neither); Socket Mode apps cannot be listed in the Marketplace; app name at most 35 characters, description at most 140, no icon from a manifest (https://docs.slack.dev/reference/app-manifest); new scopes need a reinstall; app_level_token_rotation_enabled cannot be undone; assistant_view deprecated from February 2027 (not used here).
Pages that did not cover the steps: https://docs.slack.dev/quickstart and https://docs.slack.dev/tools/bolt-js/getting-started (CLI flow, not settings clicks). The exact label text of the xoxb token on OAuth & Permissions is unverified.
