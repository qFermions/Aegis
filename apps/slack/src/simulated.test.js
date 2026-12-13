'use strict';
require('../../../scripts/adapters/socket-tripwire.js');
// Batch 16, task 24: the function the thread runner calls to run one turn of the real app against company folders.
// Only the session is a fake here (fakeRunClaude); the config, lookups, guide search, checks and outbox are the app's.

const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');

const { startSimulated } = require('./simulated.js');
const { ConfigError } = require('./config.js');
const { companyFolder, fakeRunClaude } = require('./fakes.js');

function setup(t, change = {}) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'aegis-slack-simulated-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  fs.mkdirSync(path.join(root, 'state'));
  const companyDirs = [companyFolder(root, 'A', change.a), companyFolder(root, 'B', change.b)];
  return { root, companyDirs, stateDir: path.join(root, 'state') };
}

// Wrong implementation it catches: one ts for every send (the app drops the second as a message it already has, so no
// draft), the MDM calls of every earlier turn returned with each turn, the second turn sent outside the thread (the
// first message is then not in its prompt), a company's turn sent with the other company's team or channel, and a draft
// looked up as "the newest in the outbox" (the other company's turn, sent in between, would be returned).
test('startSimulated runs one turn per send against a company folder and returns its draft, lookups, timings and MDM calls', async (t) => {
  const { companyDirs, stateDir } = setup(t);
  const runClaude = fakeRunClaude();
  const sim = startSimulated({ companyDirs, stateDir, deps: { session: { runClaude, lookupClaimProblems: () => [] } } });
  assert.deepEqual(sim.config.customers.map((c) => c.id), ['company-a', 'company-b']);
  assert.equal(sim.config.autoPost, false);

  const first = await sim.send({ companyId: 'company-a', user: 'U0SIMA01', text: 'My Mac will not print.' });
  assert.equal(first.threadTs, first.ts);
  assert.equal(first.draft.customerId, 'company-a');
  assert.equal(first.draft.messageTs, first.ts);
  assert.match(first.draft.itNote, /^Lookups ran \S+ against Test company A \(simulated: demo company, fake directory and MDM\)\.\n/);
  assert.deepEqual(first.lookups.map((e) => [e.kind, e.found]), [['directory', true], ['jamf', true], ['fleet', true]]);
  assert.deepEqual(first.lookups, first.draft.lookups);
  assert.deepEqual(Object.keys(first.timings.seconds), ['messageToLookups', 'lookupsToAnswer', 'checks', 'store', 'total']);
  assert.equal(first.mdmCalls.length, 3, 'the token, the Jamf record and the Fleet host of this turn');

  const other = await sim.send({ companyId: 'company-b', user: 'U0SIMB01', text: 'My Mac is slow.' });
  assert.equal(other.draft.customerId, 'company-b');
  assert.ok(other.mdmCalls.every((c) => c.includes('SIMB0001') || c.includes('oauth')), other.mdmCalls.join('\n'));

  const second = await sim.send({ companyId: 'company-a', user: 'U0SIMA01', text: 'It still fails after a restart.', threadTs: first.threadTs });
  assert.notEqual(second.ts, first.ts);
  assert.equal(second.threadTs, first.threadTs);
  assert.equal(second.draft.messageTs, second.ts);
  assert.equal(second.mdmCalls.length, 3, 'only this turn\'s calls');
  assert.ok(runClaude.calls[2].prompt.includes('My Mac will not print.'), 'the thread so far is in the second turn\'s prompt');
  assert.equal(sim.outbox.list().length, 3);
});

// Wrong implementation it catches: an unknown company sent to the first customer instead of refused, a send with no
// draft (a reply by someone else in the thread) read as an error or given the last draft, and a broken company folder
// loaded anyway.
test('the error and empty states: an unknown company, a turn that drafts nothing, a broken folder, a person in no directory', async (t) => {
  const { companyDirs, stateDir, root } = setup(t);
  const sim = startSimulated({ companyDirs, stateDir, deps: { session: { runClaude: fakeRunClaude(), lookupClaimProblems: () => [] } } });
  await assert.rejects(sim.send({ companyId: 'company-x', user: 'U0SIMA01', text: 'hello' }), /no company with id company-x/);

  const asked = await sim.send({ companyId: 'company-a', user: 'U0SIMA01', text: 'My printer is offline.' });
  const aside = await sim.send({ companyId: 'company-a', user: 'U0SIMA02', text: 'Mine too.', threadTs: asked.threadTs });
  assert.deepEqual([aside.draft, aside.lookups, aside.timings, aside.mdmCalls], [null, [], null, []], 'a reply by another person drafts nothing');

  const stranger = await sim.send({ companyId: 'company-a', user: 'U0NOBODY1', text: 'My laptop is slow.' });
  assert.deepEqual(stranger.lookups.map((e) => [e.kind, e.found]), [['directory', false]]);
  assert.deepEqual(stranger.mdmCalls, []);

  const broken = companyFolder(root, 'C', (f) => { delete f['devices.json']; return f; });
  assert.throws(() => startSimulated({ companyDirs: [broken], stateDir: fs.mkdtempSync(path.join(root, 'state-')) }), (e) => e instanceof ConfigError && /devices\.json: cannot be read/.test(e.message));
});
