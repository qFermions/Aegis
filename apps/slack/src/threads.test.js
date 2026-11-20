'use strict';
require('../../../scripts/adapters/socket-tripwire.js');
// threads.test.js: the thread records (batch 15, apps/slack/DESIGN.md). A thread is keyed by team id, channel and the
// root ts; its messages are kept under the state folder, mode 0600.
// Run: node --test apps/slack/src/threads.test.js

const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');

const { threadKey, ThreadStore } = require('./threads.js');

const made = [];
test.after(() => { for (const d of made) fs.rmSync(d, { recursive: true, force: true }); });
function stateDir() {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'aegis-slack-threads-'));
  made.push(d);
  return d;
}

// Wrong implementation it catches: a key made by joining the parts as given, so a channel or ts with a slash or two dots
// names a file outside the state folder.
test('threadKey takes Slack ids and a ts only', () => {
  assert.equal(threadKey({ teamId: 'T0AAAA1', channel: 'C0HELPA', threadTs: '1700000000.000100' }), 'T0AAAA1:C0HELPA:1700000000.000100');
  for (const bad of [{ teamId: '../T0', channel: 'C0HELPA', threadTs: '1.2' }, { teamId: 'T0AAAA1', channel: 'C0/x', threadTs: '1.2' }, { teamId: 'T0AAAA1', channel: 'C0HELPA', threadTs: '../../x' }, { teamId: 'T0AAAA1', channel: 'C0HELPA' }]) {
    assert.throws(() => threadKey(bad), /thread key/);
  }
});

// Wrong implementation it catches: a key or file name without the team id, so customer B's thread with the same channel
// id and ts continues customer A's; and records written with the default mode, readable by every local user.
test('a thread starts, continues in order, holds posted replies apart, and two teams never share one', () => {
  const dir = stateDir();
  const store = new ThreadStore(dir);
  const a = threadKey({ teamId: 'T0AAAA1', channel: 'C0HELP', threadTs: '1700000000.000100' });
  const b = threadKey({ teamId: 'T0BBBB2', channel: 'C0HELP', threadTs: '1700000000.000100' });
  assert.equal(store.get(a), null);
  store.appendAsker(a, { ts: '1700000000.000100', text: 'first' });
  store.appendPosted(a, { ts: '1700000001.000100', text: 'a reply a person approved' });
  store.appendAsker(a, { ts: '1700000002.000100', text: 'second' });
  store.appendAsker(b, { ts: '1700000000.000100', text: 'other team' });
  assert.deepEqual(store.get(a).messages.map((m) => [m.kind, m.text]), [['asker', 'first'], ['posted', 'a reply a person approved'], ['asker', 'second']]);
  assert.deepEqual(store.get(b).messages.map((m) => m.text), ['other team']);
  const files = fs.readdirSync(path.join(dir, 'threads'));
  assert.equal(files.length, 2);
  if (process.platform !== 'win32') {
    for (const f of files) assert.equal(fs.statSync(path.join(dir, 'threads', f)).mode & 0o777, 0o600, f);
    assert.equal(fs.statSync(path.join(dir, 'threads')).mode & 0o777, 0o700);
  }
});
