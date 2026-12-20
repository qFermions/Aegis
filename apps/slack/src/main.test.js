'use strict';
require('../../../scripts/adapters/socket-tripwire.js');
// main.test.js: the real start in Socket Mode (batch 15, apps/slack/DESIGN.md). It is never run in this batch; these tests
// cover only its refusals, before any receiver exists: the charter first, then the two tokens from the environment.
// Run: node --test apps/slack/src/main.test.js

const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');

const { main } = require('./main.js');
const { AutoPostRefused } = require('./charter.js');
const { ConfigError } = require('./config.js');
const { charterRoot } = require('./fakes.js');

const made = [];
test.after(() => { for (const d of made) fs.rmSync(d, { recursive: true, force: true }); });
// one customer per team id, in order: the first is cust-a as it always was, the next ones cust-b and cust-c
function configFile(autoPost, teams = ['T0AAAA1']) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'aegis-slack-main-'));
  made.push(root);
  fs.mkdirSync(path.join(root, 'state'));
  const customers = teams.map((teamId, i) => {
    const x = 'ABC'[i];
    fs.mkdirSync(path.join(root, `guides-${x.toLowerCase()}`));
    return { id: `cust-${x.toLowerCase()}`, teamId, helpChannels: [`C0HELP${x}`], itChannel: `C0IT${x}`, guidesDir: path.join(root, `guides-${x.toLowerCase()}`), directory: { kind: 'fake', file: i ? `x-${x}` : 'x' } };
  });
  const file = path.join(root, 'config.json');
  fs.writeFileSync(file, JSON.stringify({ stateDir: path.join(root, 'state'), autoPost, customers }));
  return file;
}
const BOTH = { SLACK_BOT_TOKEN: 'not-a-real-token', SLACK_APP_TOKEN: 'not-a-real-token' };

// Wrong implementation it catches: a start that goes on with one token missing (Bolt would fail later, after a socket), or
// that reads a token from somewhere other than the environment.
test('refuses to start with either token missing, before any receiver exists', async () => {
  const repoRoot = charterRoot(false);
  made.push(repoRoot);
  for (const env of [{}, { SLACK_BOT_TOKEN: 'not-a-real-token' }, { SLACK_APP_TOKEN: 'not-a-real-token' }, { SLACK_BOT_TOKEN: '', SLACK_APP_TOKEN: 'not-a-real-token' }]) {
    const receivers = [];
    await assert.rejects(main(['--config', configFile(false)], env, { repoRoot, makeReceiver: (o) => receivers.push(o) }), /SLACK_BOT_TOKEN and SLACK_APP_TOKEN/);
    assert.equal(receivers.length, 0);
  }
});

// Wrong implementation it catches: the token check before the charter (an unset token would hide the refusal, and a set
// one would get as far as a receiver), or a start with autoPost on and the charter refusing.
test('checks the charter first: with autoPost on and the charter refusing, AutoPostRefused whatever the tokens', async () => {
  for (const allowed of [false, undefined]) {
    const repoRoot = charterRoot(allowed);
    made.push(repoRoot);
    for (const env of [{}, BOTH]) {
      const receivers = [];
      await assert.rejects(main(['--config', configFile(true)], env, { repoRoot, makeReceiver: (o) => receivers.push(o) }), AutoPostRefused);
      assert.equal(receivers.length, 0);
    }
  }
});

// Batch 16, task 26. Wrong implementation it catches: main.js checking the charter without the teams (the batch 15 start),
// so a config with a customer in another workspace gets as far as the tokens and a receiver; or a check of the first
// customer only.
test('with autoPost on, a customer whose team is not the charter\'s workspace stops the start before any receiver', async () => {
  const repoRoot = charterRoot(true, 'T0AAAA1');
  made.push(repoRoot);
  for (const teams of [['T0BBBB2'], ['T0AAAA1', 'T0BBBB2'], ['T0BBBB2', 'T0AAAA1']]) {
    for (const env of [{}, BOTH]) {
      const receivers = [];
      await assert.rejects(main(['--config', configFile(true, teams)], env, { repoRoot, makeReceiver: (o) => receivers.push(o) }), (e) => e instanceof AutoPostRefused && e.message.includes('T0BBBB2'), teams.join(', '));
      assert.equal(receivers.length, 0, teams.join(', '));
    }
  }
});

// Wrong implementation it catches: a start with no config, or with a broken one, that runs on defaults.
test('a missing --config or a missing config file stops the start', async () => {
  await assert.rejects(main([], BOTH, { makeReceiver: () => assert.fail('no receiver') }), /--config/);
  await assert.rejects(main(['--config', path.join(os.tmpdir(), 'aegis-slack-no-such-config.json')], BOTH, { makeReceiver: () => assert.fail('no receiver') }), ConfigError);
});
