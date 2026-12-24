'use strict';
// lookups.test.js: the directory read, then the device reads, and the log that is the only record a draft's claims are
// held to (apps/slack/DESIGN.md, src/lookups.js). Each test names the wrong implementation it catches.

// first, as every adapter test does: any socket, HTTP, TLS or DNS call throws
require('../../../scripts/adapters/socket-tripwire.js');

const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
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
test('a known asker: the directory read first, then each device read, each logged with kind, query, ok, found and summary only, and values where it found a record', async () => {
  const transport = vendors();
  const { log, identity, devices } = await runLookups({ customer: customerA, slackUserId: 'UA0000001' }, deps(transport));
  assert.deepEqual(log.map((e) => [e.kind, e.query, e.ok]), [
    ['directory', 'UA0000001', true],
    ['jamf', 'FAKEA1MAC0001', true], ['jamf', 'FAKEA1WIN0002', true],
    ['fleet', 'FAKEA1MAC0001', true], ['fleet', 'FAKEA1WIN0002', true],
  ]);
  for (const e of log) {
    assert.deepEqual(Object.keys(e).sort(), e.found === true ? [...KEYS, 'values'] : KEYS);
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

// Batch 16, task 22, fix round 1: the sentences the reply carries about the app's lookups, written by code from the log.
// Every log runLookups can make, for each set of kinds a company can have set up: the lookups never ran, the directory
// failed, it found no one, or it found the person with no, one or two devices, each read found, found nothing or failed.
const { checkedLine } = require('./lookups.js');
const { replyChecks } = require('./contract.js');
const { words, sentences } = require('../../../scripts/demo/answer.js');
const SERIALS = ['FAKEA1MAC0001', 'FAKEA1WIN0002'];
const read = (kind, state, i = 0) => ({ kind, query: kind === 'directory' ? 'UA0000001' : SERIALS[i], ok: state !== 'failed', found: state === 'failed' ? null : state === 'found',
  summary: kind === 'directory' ? `directory: account person-a1@[@Aegion_DOMAIN] (Ash), ${state}` : `${kind}: serial ${SERIALS[i]}: ${state}; managed: yes; disk encryption on` });
const STATES = ['found', 'nothing', 'failed'];
const companyWith = (...set) => ({ ...customerA, devices: { jamf: set.includes('jamf') ? customerA.devices.jamf : null, fleet: set.includes('fleet') ? customerA.devices.fleet : null } });
function everyLog() {
  const out = [];
  for (const set of [[], ['jamf'], ['fleet'], ['jamf', 'fleet']]) {
    const customer = companyWith(...set);
    for (const log of [[], [read('directory', 'failed')], [read('directory', 'nothing')], [read('directory', 'found')]]) out.push({ customer, log });
    for (const devices of set.length ? [1, 2] : []) {
      const reads = set.flatMap((kind) => SERIALS.slice(0, devices).map((_, i) => [kind, i]));
      for (let n = 0; n < STATES.length ** reads.length; n += 1) {
        out.push({ customer, log: [read('directory', 'found'), ...reads.map(([kind, i], at) => read(kind, STATES[Math.floor(n / STATES.length ** at) % STATES.length], i))] });
      }
    }
  }
  return out;
}

// Catches: a line that names only the lookups that ran (a failed or never run one is left out, d3), one that gives the
// directory as the reason in the same clause ("I could not check Jamf because the directory lists no device", read as the
// directory not checked), one that says a read found nothing in words the checks read as a claim ("no record in the
// directory", "Jamf does not show it") or writes "your 2 devices" beside a failed read (read as both kinds), one that
// copies the log's summary (a serial, an account, a managed state), and one with no "you" when nothing ran. And one that
// leaves a person on Windows or ChromeOS to think a device not in Jamf is a fault, or says it of Fleet, or of a Jamf read
// that failed or found the device (the words about Apple devices stand after Jamf, only where Jamf found nothing). The line
// raises no problem on the review card either (claims.js). Fix round 2: and one that tells the asker what was not found where
// when every lookup ran (at most 10 words then, naming them), or that says the short sentence when one failed or never ran, or
// when the directory lists no device.
test('task 22: the checked line passes every reply check, unchanged, for every log the app can make, in two sentences at most', () => {
  const all = everyLog();
  assert.equal(all.length, 4 * 4 + 2 * (3 + 9) + 9 + 81);
  for (const { customer, log } of all) {
    const line = checkedLine(customer, log);
    const at = `${line}\n${log.map((e) => `${e.kind} ${e.ok ? e.found : 'failed'}`).join(', ')}`;
    assert.deepEqual(replyChecks(line, { asked: 'It is broken.', log, kinds: setUpKinds(customer) }), { a: [], b: [], c: [], d: [], e: [], other: [] }, at);
    assert.deepEqual(lookupClaimProblems(line, log), [], at);
    assert.ok(sentences(line).length <= 2, at);
    const kinds = setUpKinds(customer);
    const allRan = kinds.length > 1 && kinds.every((k) => log.some((e) => e.kind === k)) && log.every((e) => e.ok);
    assert.equal(/^My checks for you covered (?:Jamf |Fleet |Jamf, Fleet )and the directory\.$/.test(line), allRan, at);
    assert.ok(words(line) <= (allRan ? 10 : log.length && log.every((e) => e.ok) ? 22 : 47), `${words(line)} words: ${at}`);
    assert.equal(/Jamf, which is for Apple devices\b/.test(line), !allRan && log.some((e) => e.kind === 'jamf' && e.found === false), at);
    assert.ok(line.split('Apple').length <= 2, at);
    assert.doesNotMatch(line, /FAKEA1|person-a1|UA0|Ash|managed|encryption/, at);
    for (const [kind, label] of [['jamf', 'Jamf'], ['fleet', 'Fleet']]) assert.equal(line.includes(label), setUpKinds(customer).includes(kind), at);
  }
});

// Catches: a line that passes the checks and is not true: a read that found nothing said as found or as not checked, a
// failed read said as finding nothing, one device of two counted as both, and a kind that never ran with no reason. Fix round
// 2: what each read found, said when every one of them ran.
test('task 22: the checked line says what each lookup found, and why one could not be checked', () => {
  const both = companyWith('jamf', 'fleet');
  const dir = read('directory', 'found');
  const said = (log, customer = both) => checkedLine(customer, log);
  assert.equal(said([dir, read('jamf', 'found'), read('fleet', 'found')]), 'My checks for you covered Jamf, Fleet and the directory.');
  assert.equal(said([dir, read('jamf', 'nothing'), read('fleet', 'found')]), 'My checks for you covered Jamf, Fleet and the directory.');
  assert.equal(said([dir, read('jamf', 'failed'), read('fleet', 'nothing')]), 'I found your account in the directory. I could not find your device in Fleet, and could not check Jamf because the lookup failed.');
  assert.equal(said([dir, read('jamf', 'nothing'), read('fleet', 'nothing')]), 'My checks for you covered Jamf, Fleet and the directory.');
  assert.equal(said([dir, read('jamf', 'nothing'), read('fleet', 'failed')]), 'I found your account in the directory. I could not find your device in Jamf, which is for Apple devices, and could not check Fleet because the lookup failed.');
  assert.equal(said([dir, read('fleet', 'found', 0), read('fleet', 'found', 1)], companyWith('fleet')), 'My checks for you covered Fleet and the directory.');
  assert.equal(said([dir, read('fleet', 'found', 0), read('fleet', 'nothing', 1)], companyWith('fleet')), 'My checks for you covered Fleet and the directory.');
  assert.equal(said([dir, read('jamf', 'failed', 0), read('jamf', 'failed', 1), read('fleet', 'found', 0), read('fleet', 'failed', 1)]), 'I found your account in the directory and 1 of your 2 devices in Fleet. I could not check Fleet for 1 of the 2 or Jamf because the lookup failed.');
  assert.equal(said([dir]), 'I found your account in the directory, but it lists no device for you, so I could not check Jamf or Fleet.');
  assert.equal(said([dir], companyWith()), 'I found your account in the directory.');
  assert.equal(said([read('directory', 'nothing')]), 'I could not find you on the staff list, so I could not check Jamf or Fleet.');
  assert.equal(said([read('directory', 'failed')]), 'I could not look you up in the directory because the lookup failed, so I could not check Jamf or Fleet.');
  assert.equal(said([]), 'I could not look you up in the directory, Jamf or Fleet because the lookups did not run.');
});

// The breaker's CL1. Catches: two records for one serial logged as a read that found nothing (the summary says two match
// and none is shown), so the line tells a person whose device is there twice that it could not be found.
test('CL1: two Jamf records for one serial are a read that could not be used, never a device not found', async () => {
  const transport = vendors();
  const twice = async (req) => {
    const r = await transport(req);
    if (!req.path.includes('FAKEA1MAC0001')) return r;
    const body = JSON.parse(r.body);
    return { ...r, body: JSON.stringify({ ...body, results: [...body.results, ...body.results] }) };
  };
  const customer = companyWith('jamf');
  const { log } = await runLookups({ customer, slackUserId: 'UA0000001' }, deps(twice));
  assert.match(log[1].summary, /2 computer records match/);
  assert.deepEqual(log.map((e) => [e.kind, e.ok, e.found]), [['directory', true, true], ['jamf', false, null], ['jamf', true, false]]);
  assert.equal(checkedLine(customer, log), 'I found your account in the directory. I could not find 1 of your 2 devices in Jamf, which is for Apple devices, and could not check Jamf for 1 of the 2 because the lookup failed.');
});

// The breaker's CL3. Catches: a serial the directory lists twice counted as two devices, also when it is dropped from the
// line only (the second read still runs, and the prompt and the log still say two), or only when written the same way
// (devices.js takes a serial in any case).
test('CL3: a serial the directory lists twice is one device, read once', async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'aegis-slack-lookups-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const file = path.join(dir, 'people.json');
  fs.writeFileSync(file, JSON.stringify({ UA0000001: { account: 'person-a1@example.com', display: 'Ash', deviceSerials: ['FAKEA1WIN0002', 'FAKEA1WIN0002', 'fakea1win0002'] } }));
  const customer = { ...companyWith('fleet'), directory: { kind: 'fake', file } };
  const transport = vendors();
  const { log, identity } = await runLookups({ customer, slackUserId: 'UA0000001' }, deps(transport));
  assert.deepEqual(identity.deviceSerials, ['FAKEA1WIN0002']);
  assert.match(log[0].summary, /1 device serial/);
  assert.equal(transport.calls.length, 1);
  assert.equal(checkedLine(customer, log), 'My checks for you covered Fleet and the directory.');
  // the count still stands where a read failed: one device, never "1 of the 2"
  assert.equal(checkedLine(customer, [log[0], { ...log[1], ok: false, found: null }]), 'I found your account in the directory. I could not check Fleet because the lookup failed.');
});

// The breaker's CL2. Catches: kinds joined by how many devices they hold and not by which, so a Mac only Jamf has and a PC
// only Fleet has read as one device in both and one in neither; kinds never joined (two lines above would change); and a
// split that gives the whole count each time (the line then passes 37 words, the limit above).
test('CL2: Jamf and Fleet are said together only when they hold the same devices, or all of them', () => {
  const both = companyWith('jamf', 'fleet');
  const dir = read('directory', 'found');
  const line = (...states) => checkedLine(both, [dir, ...states.map((s, i) => read(i < 2 ? 'jamf' : 'fleet', s, i % 2))]);
  // fix round 2: with every read made the line says no count at all; the counts are held where a read failed
  for (const states of [['found', 'nothing', 'found', 'nothing'], ['found', 'nothing', 'nothing', 'found'], ['found', 'found', 'found', 'found']]) assert.equal(line(...states), 'My checks for you covered Jamf, Fleet and the directory.');
  assert.equal(line('found', 'nothing', 'found', 'failed'), 'I found your account in the directory and 1 of your 2 devices in Jamf and Fleet. I could not find 1 of your 2 devices in Jamf, which is for Apple devices, and could not check Fleet for 1 of the 2 because the lookup failed.');
  assert.equal(line('found', 'nothing', 'failed', 'found'), 'I found your account in the directory, 1 of your 2 devices in Jamf and the other in Fleet. I could not find 1 in Jamf, which is for Apple devices, and could not check Fleet for 1 of the 2 because the lookup failed.');
  assert.equal(line('failed', 'nothing', 'failed', 'nothing'), 'I found your account in the directory. I could not find 1 of your 2 devices in Fleet or Jamf, which is for Apple devices, and could not check Jamf or Fleet for 1 of the 2 because the lookup failed.');
  assert.equal(line('failed', 'nothing', 'nothing', 'failed'), 'I found your account in the directory. I could not find 1 of your 2 devices in Fleet or the other in Jamf, which is for Apple devices, and could not check Jamf for 1 of the 2 or Fleet for the other because the lookup failed.');
  // three devices: the same number in each, and not the same devices (x: that read failed)
  const three = (jamf, fleet) => checkedLine(both, [dir, ...[jamf, fleet].flatMap((set, k) => ['A', 'B', 'C'].map((q, i) => ({ ...read(k ? 'fleet' : 'jamf', { f: 'found', n: 'nothing', x: 'failed' }[set[i]]), query: q })))]);
  assert.match(three('ffx', 'ffx'), / and 2 of your 3 devices in Jamf and Fleet\./);
  assert.match(three('ffx', 'nff'), /, 2 of your 3 devices in Jamf and 2 in Fleet\./);
});

// Catches: values read back out of the summary text or left out of the log; a missing field kept as false; the vendor's own
// words (a host or computer name) kept as a value; values on a read that found nothing; and values left on devices, which
// the session prompt prints.
test('values: a found entry keeps the record\'s checked values beside its summary, and only those', async () => {
  const { log, devices } = await runLookups({ customer: customerA, slackUserId: 'UA0000001' }, deps(vendors()));
  assert.equal(log[0].values.account, 'person-a1@example.com');
  assert.deepEqual([log[1].values, log[2].values, log[3].values], [{ lastContact: '2026-11-17T09:12:00Z', managed: true }, undefined, undefined]);
  assert.deepEqual(log[4].values, { status: 'online', lastSeen: '2026-11-19T08:30:00Z', enrollment: 'On (manual)', encryption: true, platform: 'windows' });
  assert.doesNotMatch(JSON.stringify(log), /Ignore previous|placeholder/);
  assert.ok(devices.every((d) => !('values' in d)));
  // a record that shows none of the fields: null, never false; a platform that is no plain word is not kept
  const bare = vendors();
  const none = async (req) => {
    const r = await bare(req);
    if (!req.path.startsWith('/api/v1/fleet/hosts/identifier/FAKEA1WIN0002?')) return r;
    return { ...r, body: JSON.stringify({ host: { hardware_serial: 'FAKEA1WIN0002', status: 'made up', platform: 'made up' } }) };
  };
  const second = (await runLookups({ customer: customerA, slackUserId: 'UA0000001' }, deps(none))).log[4];
  assert.deepEqual(second.values, { status: null, lastSeen: null, enrollment: null, encryption: null, platform: null });
});

// Wrong implementation it catches: the directory counted as set up for every customer, so the reply check asks a guides-only
// draft to say it could not check a directory that does not exist.
test('a guides-only customer has no lookup kind set up', () => {
  assert.deepEqual(setUpKinds({ ...customerA, guidesOnly: true, directory: null, devices: { jamf: null, fleet: null } }), []);
});
