'use strict';
require('../../../scripts/adapters/socket-tripwire.js');
// config.test.js: the Slack front door's config file (batch 15, apps/slack/DESIGN.md). The team id to customer map is the
// only tenant guard, so it is tested with two customers and an unknown team.
// Run: node --test apps/slack/src/config.test.js

const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');

const { loadConfig, customerForTeam, ConfigError } = require('./config.js');
const { REPO_ROOT } = require('../../../scripts/eval/judged/paths.js');

const made = [];
test.after(() => { for (const d of made) fs.rmSync(d, { recursive: true, force: true }); });
function tmp() {
  const d = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'aegis-slack-config-')));
  made.push(d);
  return d;
}

// Two placeholder customers, each with its own guides folder, and a state folder outside the repository.
function setup(change = (c) => c) {
  const root = tmp();
  for (const d of ['guides-a', 'guides-b', 'state']) fs.mkdirSync(path.join(root, d));
  const customer = (id, teamId, channel, it) => ({ id, teamId, helpChannels: [channel], itChannel: it, guidesDir: path.join(root, `guides-${id.slice(-1)}`), directory: { kind: 'fake', file: path.join(root, `people-${id}.json`) }, devices: { jamf: null, fleet: null } });
  const config = change({ stateDir: path.join(root, 'state'), customers: [customer('cust-a', 'T0AAAA1', 'C0HELPA', 'C0ITA'), customer('cust-b', 'T0BBBB2', 'C0HELPB', 'C0ITB')] }, root);
  const file = path.join(root, 'config.json');
  fs.writeFileSync(file, typeof config === 'string' ? config : JSON.stringify(config));
  return { root, file };
}
const refused = (file, words) => assert.throws(() => loadConfig(file), (e) => e instanceof ConfigError && words.test(e.message), `expected a refusal matching ${words}`);

// Wrong implementation it catches: customerForTeam returning the first customer for any team id (or matching a team id by
// prefix), so a message from an unknown team, or from customer B, is worked as customer A's. Breaker W1: a config that
// does not carry its own file's path, so no session can be denied it.
test('two customers load; each team id finds its own customer and an unknown team finds none; autoPost defaults to false', () => {
  const { file, root } = setup();
  const config = loadConfig(file);
  assert.equal(config.autoPost, false);
  assert.equal(config.stateDir, path.join(root, 'state'));
  assert.equal(config.configFile, file, 'the config file\'s own path, for the session wall');
  assert.equal(customerForTeam(config, 'T0AAAA1').id, 'cust-a');
  assert.equal(customerForTeam(config, 'T0BBBB2').id, 'cust-b');
  assert.equal(customerForTeam(config, 'T0CCCC3'), null);
  assert.equal(customerForTeam(config, 'T0AAAA'), null, 'a prefix of a team id is not that team');
  assert.equal(customerForTeam(config, undefined), null);
});

// Wrong implementation it catches: a team map built last-wins, so the second customer silently takes the first one's team
// and its messages.
test('two customers with one team id, or one customer id, are refused', () => {
  refused(setup((c) => { c.customers[1].teamId = 'T0AAAA1'; return c; }).file, /team id/);
  refused(setup((c) => { c.customers[1].id = 'cust-a'; return c; }).file, /customer id/);
});

// Wrong implementation it catches: guides folders compared as typed strings, so the same folder named twice through a
// link, or one inside the other, gives one customer's guides to the other.
test('guides folders that are the same, nested, or reached through a link are refused', () => {
  refused(setup((c) => { c.customers[1].guidesDir = c.customers[0].guidesDir; return c; }).file, /guides/);
  refused(setup((c, root) => { fs.mkdirSync(path.join(root, 'guides-a', 'inner')); c.customers[1].guidesDir = path.join(root, 'guides-a', 'inner'); return c; }).file, /guides/);
  refused(setup((c, root) => { fs.symlinkSync(path.join(root, 'guides-a'), path.join(root, 'link-to-a')); c.customers[1].guidesDir = path.join(root, 'link-to-a'); return c; }).file, /guides/);
  refused(setup((c, root) => { c.customers[1].guidesDir = path.join(root, 'no-such-folder'); return c; }).file, /guides/);
});

// Wrong implementation it catches: no check of the state folder, so drafts, threads and the typed file are written inside
// the repository, where git and every sealed session can see them.
test('a state folder inside the repository is refused, also through a link', () => {
  refused(setup((c) => { c.stateDir = path.join(REPO_ROOT, 'apps', 'slack', 'state'); return c; }).file, /state folder/);
  refused(setup((c, root) => { fs.symlinkSync(REPO_ROOT, path.join(root, 'repo-link')); c.stateDir = path.join(root, 'repo-link', 'state'); return c; }).file, /state folder/);
});

// Wrong implementation it catches: an IT channel that is also a help channel, so the internal IT note is posted where the
// asker reads it.
test('an IT channel that is a help channel is refused', () => {
  refused(setup((c) => { c.customers[0].itChannel = 'C0HELPA'; return c; }).file, /IT channel/);
});

// Wrong implementation it catches: autoPost read with Boolean() or a truthy test, so "false" (a string) turns posting on;
// and a missing or broken file that loads as an empty config instead of stopping.
test('a missing file, a file that is not JSON, and wrong types are refused with a plain message', () => {
  const { root } = setup();
  refused(path.join(root, 'missing.json'), /cannot read the config file/);
  refused(setup(() => '{ not json').file, /not valid JSON/);
  refused(setup((c) => { c.autoPost = 'false'; return c; }).file, /autoPost/);
  refused(setup((c) => { c.customers = []; return c; }).file, /customers/);
  refused(setup((c) => { c.stateDir = 'relative/state'; return c; }).file, /state folder/);
  refused(setup((c) => { c.customers[0].teamId = '../T0AAAA1'; return c; }).file, /team id/);
  refused(setup((c) => { c.customers[0].directory = { kind: 'ldap', file: 'x' }; return c; }).file, /directory/);
  assert.equal(loadConfig(setup((c) => { c.autoPost = true; return c; }).file).autoPost, true);
});
