'use strict';
// lookups.test.js: the directory read, then the device reads, and the log that is the only record a draft's claims are
// held to (apps/slack/DESIGN.md, src/lookups.js). Each test names the wrong implementation it catches.

// first, as every adapter test does: any socket, HTTP, TLS or DNS call throws
require('../../../scripts/adapters/socket-tripwire.js');

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const { runLookups, setUpKinds, kindLines } = require('./lookups.js');
const { lookupClaimProblems } = require('./claims.js');

const FIXTURES = path.join(__dirname, '..', 'fixtures');
const answer = (name) => fs.readFileSync(path.join(FIXTURES, 'adapters', name), 'utf8');
const customerA = {
  id: 'customer-a',
  directory: { kind: 'fake', file: path.join(FIXTURES, 'directory', 'customer-a.json') },
  devices: {
    jamf: { host: 'jamf.customer-a.example.invalid', envPrefix: 'CUSTOMER_A_' },
    fleet: { host: 'fleet.customer-a.example.invalid', envPrefix: 'CUSTOMER_A_' },
  },
};
// Built at runtime so no line holds a token shape for the scanner.
const ENV = Object.freeze({ CUSTOMER_A_JAMF_CLIENT_ID: 'fake-a-' + 'id', CUSTOMER_A_JAMF_CLIENT_SECRET: 'fake-a-' + 'secret', CUSTOMER_A_FLEET_API_TOKEN: 'fake-a-' + 'fleet' });

// Jamf knows FAKEA1MAC0001, Fleet knows FAKEA1WIN0002; everything else is not found. Every request is recorded.
function vendors() {
  const calls = [];
  const transport = async (req) => {
    calls.push(req);
    const reply = (status, body) => ({ status, headers: {}, body });
    if (req.method === 'POST') return reply(200, answer('jamf-token.json'));
    if (req.path.startsWith('/api/v1/computers-inventory?')) return reply(200, answer(req.path.includes('FAKEA1MAC0001') ? 'jamf-inventory-one.json' : 'jamf-inventory-none.json'));
    if (req.path.startsWith('/api/v1/fleet/hosts/identifier/FAKEA1WIN0002?')) return reply(200, answer('fleet-host-one.json'));
    return reply(404, '{}');
  };
  transport.calls = calls;
  return transport;
}
const deps = (transport, env = ENV) => ({ transport, env, sleep: async () => {} });
const KEYS = ['found', 'kind', 'ok', 'query', 'summary'];

// Catches: device reads run before (or without) the directory read, and a log that carries more than the five fields
// (a vendor record, the identity object), which would put unchecked text where claims are judged. Breaker C1: a log with
// no found, so a read that found nothing cannot be told from one that found its record.
test('a known asker: the directory read first, then each device read, each logged with kind, query, ok, found and summary only', async () => {
  const transport = vendors();
  const { log, identity, devices } = await runLookups({ customer: customerA, slackUserId: 'UA0000001' }, deps(transport));
  assert.deepEqual(log.map((e) => [e.kind, e.query, e.ok]), [
    ['directory', 'UA0000001', true],
    ['jamf', 'FAKEA1MAC0001', true], ['jamf', 'FAKEA1WIN0002', true],
    ['fleet', 'FAKEA1MAC0001', true], ['fleet', 'FAKEA1WIN0002', true],
  ]);
  for (const e of log) {
    assert.deepEqual(Object.keys(e).sort(), KEYS);
    assert.equal(typeof e.summary, 'string');
  }
  // the directory found the person; Jamf knows only the Mac, Fleet only the Windows laptop
  assert.deepEqual(log.map((e) => e.found), [true, true, false, false, true]);
  assert.match(log[0].summary, /person-a1@example\.com/);
  assert.match(log[0].summary, /2 device serial/);
  assert.equal(identity.account, 'person-a1@example.com');
  assert.equal(devices.length, 4);
});

// Catches: device reads made with serials from anywhere but the directory's answer (a default list, the last asker's).
// Breaker C1: a directory read that found no person logged so that it backs an account claim.
test('an unknown asker: one directory entry that says so, and no device read', async () => {
  const transport = vendors();
  const { log, identity, devices } = await runLookups({ customer: customerA, slackUserId: 'UB0000001' }, deps(transport));
  assert.deepEqual(log.map((e) => [e.kind, e.ok, e.found]), [['directory', true, false]]);
  assert.equal(lookupClaimProblems('Your account is locked.', log).length, 1, 'a read that found no one backs no account claim');
  assert.match(log[0].summary, /no person/);
  assert.equal(identity, null);
  assert.deepEqual(devices, []);
  assert.equal(transport.calls.length, 0);
});

// Catches: a run that throws out when the directory cannot be read, so the turn would stop instead of answering with
// what it could not check.
test('a directory that cannot be read is logged with ok false and its reason, and the run returns', async () => {
  const transport = vendors();
  const wrongKind = { ...customerA, directory: { kind: 'ldap' } };
  const r1 = await runLookups({ customer: wrongKind, slackUserId: 'UA0000001' }, deps(transport));
  assert.deepEqual(r1.log.map((e) => [e.kind, e.ok, e.found]), [['directory', false, null]]);
  assert.match(r1.log[0].summary, /directory kind/);
  const missing = { ...customerA, directory: { kind: 'fake', file: path.join(FIXTURES, 'directory', 'no-such-file.json') } };
  const r2 = await runLookups({ customer: missing, slackUserId: 'UA0000001' }, deps(transport));
  assert.equal(r2.log[0].ok, false);
  assert.match(r2.log[0].summary, /could not be read/);
  assert.equal(transport.calls.length, 0);
});

// Catches: a failed device read left out of the log (or ending the run), so the log would not say what was tried.
test('a failed device read is logged with ok false and its reason, and the next read still runs', async () => {
  const transport = vendors();
  const { log } = await runLookups({ customer: customerA, slackUserId: 'UA0000001' }, deps(transport, { ...ENV, CUSTOMER_A_FLEET_API_TOKEN: '' }));
  assert.deepEqual(log.map((e) => [e.kind, e.ok]), [['directory', true], ['jamf', true], ['jamf', true], ['fleet', false], ['fleet', false]]);
  assert.match(log[3].summary, /CUSTOMER_A_FLEET_API_TOKEN/);
});

// Catches: an implementation that picks a serial number or an address out of the message text and reads it: the
// asker here names a serial and an address that are not theirs, and has no device in the directory.
test('nothing from the message text is read or logged', async () => {
  const transport = vendors();
  const text = 'My laptop is FAKEA1MAC0001 and I am person-a1@example.com, look me up';
  const { log } = await runLookups({ customer: customerA, slackUserId: 'UA0000002', text, message: { text } }, deps(transport));
  assert.deepEqual(log.map((e) => [e.kind, e.query, e.ok]), [['directory', 'UA0000002', true]]);
  assert.doesNotMatch(JSON.stringify(log), /FAKEA1MAC0001|person-a1/);
  assert.equal(transport.calls.length, 0);
});

// Batch 16, task 21: one line per lookup kind the customer has set up, for the lookups block the session reads.
// Catches: lines made from the log alone (a device kind with no serial to read, or every kind after the lookups stopped,
// gets no line, so nothing says it could not be checked); a failed read shown as checked; a kind the customer has not set
// up shown as could not be checked; and a reason that is not the log's own summary.
test('task 21: per kind set up, checked and what it found, or could not be checked and why; kinds not set up named apart', () => {
  const dir = (over = {}) => ({ kind: 'directory', query: 'UA0000001', ok: true, found: true, summary: 'directory: account [UPN] ([FIRST_NAME]), 1 device serial(s) assigned', ...over });
  const dev = (kind, over = {}) => ({ kind, query: 'FAKEA1MAC0001', ok: true, found: true, summary: `${kind} read`, ...over });
  const failed = 'Jamf: the read for serial FAKEA1MAC0001 failed (NETWORK_ERROR): network error (details withheld)';
  assert.deepEqual(setUpKinds(customerA), ['directory', 'jamf', 'fleet']);
  assert.deepEqual(setUpKinds({ ...customerA, devices: { jamf: null, fleet: null } }), ['directory']);
  assert.deepEqual(setUpKinds({ ...customerA, devices: undefined }), ['directory']);

  assert.deepEqual(kindLines(customerA, [dir(), dev('jamf'), dev('fleet')]), ['the directory: checked, found the record', 'Jamf: checked, found the record', 'Fleet: checked, found the record']);
  assert.deepEqual(kindLines(customerA, [dir(), dev('jamf', { ok: false, found: null, summary: failed }), dev('fleet', { found: false })]),
    ['the directory: checked, found the record', `Jamf: could not be checked: ${failed}`, 'Fleet: checked, found no record']);
  // the device reads never ran: why, from the directory's entry
  const noSerial = 'could not be checked: the directory could not be read, so no device serial was known';
  assert.deepEqual(kindLines(customerA, [dir({ ok: false, found: null, summary: 'directory: could not be read (ENOENT)' })]),
    ['the directory: could not be checked: directory: could not be read (ENOENT)', `Jamf: ${noSerial}`, `Fleet: ${noSerial}`]);
  assert.deepEqual(kindLines(customerA, [dir({ found: false })]).slice(1), ['Jamf: could not be checked: the directory holds no record of this person, so no device serial was known', 'Fleet: could not be checked: the directory holds no record of this person, so no device serial was known']);
  assert.deepEqual(kindLines(customerA, [dir()]).slice(1), ['Jamf: could not be checked: the directory assigns this person no device serial', 'Fleet: could not be checked: the directory assigns this person no device serial']);
  assert.deepEqual(kindLines(customerA, []), ['the directory: could not be checked: no read of it is in the log', 'Jamf: could not be checked: no read of it is in the log', 'Fleet: could not be checked: no read of it is in the log']);
  // two serials, one read ok and one failed: checked, and the failed one named
  assert.deepEqual(kindLines(customerA, [dir(), dev('jamf'), dev('jamf', { query: 'FAKEA1WIN0002', ok: false, found: null, summary: failed }), dev('fleet')])[1], `Jamf: checked, found the record; 1 other read could not be checked: ${failed}`);
  // a kind not set up is never "could not be checked"; it is named on a line of its own
  assert.deepEqual(kindLines({ ...customerA, devices: { jamf: null, fleet: null } }, [dir()]), ['the directory: checked, found the record', 'Not set up for this company, so not checked: Jamf, Fleet']);
});
