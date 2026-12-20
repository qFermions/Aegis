#!/bin/bash
# Start Aegis Slack.command: double-click on a Mac to try the Slack front door with no Slack and no token. It runs
# apps/slack/src/launch.js from this folder: the demo company against a fake Slack on this computer, and a review page
# in your browser where you type as a demo person and approve the drafts. Options are passed on (for example
# --fake-session). The steps: docs/aegis/slack/owner-setup.md

cd "$(dirname "$0")" || exit 1

if ! command -v node >/dev/null 2>&1; then
  echo "Aegis Slack needs Node.js 24 or newer, and this computer has no Node.js."
  echo "Install it from https://nodejs.org (the LTS version), then double-click Start Aegis Slack again."
  read -r -p "Press Enter to close this window. " _
  exit 1
fi

major="$(node -p 'process.versions.node.split(".")[0]' 2>/dev/null)"
if ! [[ "$major" =~ ^[0-9]+$ ]] || (( major < 24 )); then
  echo "Aegis Slack needs Node.js 24 or newer; this computer has Node.js ${major:-of an unknown version}."
  echo "Install a newer one from https://nodejs.org (the LTS version), then double-click Start Aegis Slack again."
  read -r -p "Press Enter to close this window. " _
  exit 1
fi

if [ ! -d apps/slack/node_modules/@slack/bolt ]; then
  echo "Aegis Slack needs its Slack library, which is not installed in this folder yet."
  echo "Installing it downloads it from the npm registry (internet needed, about a minute). The command is:"
  echo "  npm ci --ignore-scripts --prefix apps/slack"
  read -r -p "Install it now? Type y and press Enter, or just press Enter to stop: " answer
  if [ "$answer" != "y" ] && [ "$answer" != "Y" ]; then
    echo "Not installed. Run the command above in this folder, or double-click Start Aegis Slack again and type y."
    exit 1
  fi
  if ! npm ci --ignore-scripts --prefix apps/slack; then
    read -r -p "The install failed (see above). Press Enter to close this window. " _
    exit 1
  fi
fi

node apps/slack/src/launch.js "$@"
code=$?
if [ "$code" -ne 0 ]; then
  read -r -p "Aegis Slack stopped with an error (code $code). Press Enter to close this window. " _
fi
exit "$code"
