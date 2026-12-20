#!/usr/bin/env node
'use strict';
// main.js: the real start of the Slack front door in Socket Mode (batch 15, apps/slack/DESIGN.md). Not run in batch 15.
// Usage: SLACK_BOT_TOKEN=... SLACK_APP_TOKEN=... node apps/slack/src/main.js --config <file>
// The two tokens come from the environment only. Order: the config, then the owner's charter when autoPost is on, for
// every customer's team (it throws AutoPostRefused before a token is read), then both tokens, then the receiver and the app.

const { SocketModeReceiver } = require('@slack/bolt');

const { REPO_ROOT } = require('../../../scripts/eval/judged/paths.js');
const { loadConfig } = require('./config.js');
const { requireAutoPostForCustomers } = require('./charter.js');
const { createApp } = require('./app.js');

async function main(argv = process.argv.slice(2), env = process.env, deps = {}) {
  const at = argv.indexOf('--config');
  if (at < 0 || !argv[at + 1]) throw new Error('usage: node apps/slack/src/main.js --config <file>, with SLACK_BOT_TOKEN and SLACK_APP_TOKEN in the environment');
  const config = loadConfig(argv[at + 1]);
  const repoRoot = deps.repoRoot || REPO_ROOT;
  if (config.autoPost) requireAutoPostForCustomers(repoRoot, config.customers);
  const token = env.SLACK_BOT_TOKEN;
  const appToken = env.SLACK_APP_TOKEN;
  if (!token || !appToken) throw new Error('SLACK_BOT_TOKEN and SLACK_APP_TOKEN must both be set in the environment; nothing was started');
  const receiver = (deps.makeReceiver || ((options) => new SocketModeReceiver(options)))({ appToken });
  const app = createApp({ config, repoRoot, receiver, deps: { token } });
  await app.start();
  return app;
}

if (require.main === module) {
  main().catch((e) => {
    process.stderr.write(`aegis-slack: ${e && e.message ? e.message : 'failed'}\n`);
    process.exitCode = 1;
  });
}

module.exports = { main };
