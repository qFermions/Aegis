'use strict';
// devices.test.js: each serial the directory assigns is read through the existing read-only Jamf and Fleet clients,
// with that customer's own settings, through an injected transport (apps/slack/DESIGN.md, src/devices.js).
// Each test names the wrong implementation it catches.

// first, as every adapter test does: any socket, HTTP, TLS or DNS call throws, so no test can reach a real vendor
require('../../../scripts/adapters/socket-tripwire.js');

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const { lookupDevices } = require('./devices.js');

const FIXTURES = path.join(__dirname, '..', 'fixtures', 'adapters');
const answer = (name) => fs.readFileSync(path.join(FIXTURES, name), 'utf8');

const settings = (letter) => ({
  jamf: { host: `jamf.customer-${letter}.example.invalid`, envPrefix: `CUSTOMER_${letter.toUpperCase()}_` },
  fleet: { host: `fleet.customer-${letter}.example.invalid`, envPrefix: `CUSTOMER_${letter.toUpperCase()}_` },
});
const A = { id: 'customer-a', devices: settings('a') };
const B = { id: 'customer-b', devices: settings('b') };

// Built at runtime so no line holds a token shape for the scanner. The unprefixed names hold a third set of values: an
// implementation that hands the whole environment to the clients would send them.
const ENV = Object.freeze({
  CUSTOMER_A_JAMF_CLIENT_ID: 'fake-a-' + 'id', CUSTOMER_A_JAMF_CLIENT_SECRET: 'fake-a-' + 'secret', CUSTOMER_A_FLEET_API_TOKEN: 'fake-a-' + 'fleet',
  CUSTOMER_B_JAMF_CLIENT_ID: 'fake-b-' + 'id', CUSTOMER_B_JAMF_CLIENT_SECRET: 'fake-b-' + 'secret', CUSTOMER_B_FLEET_API_TOKEN: 'fake-b-' + 'fleet',
  JAMF_URL: 'jamf.global.example.invalid', JAMF_CLIENT_ID: 'fake-global-' + 'id', JAMF_CLIENT_SECRET: 'fake-global-' + 'secret',
  FLEET_URL: 'fleet.global.example.invalid', FLEET_API_TOKEN: 'fake-global-' + 'fleet',
});

// A fake Jamf and a fake Fleet: every request is recorded; the answer depends on the host and the serial asked for.
// jamf and fleet map a serial to a fixture name, a status number, or nothing (no record).
function vendors({ jamf = {}, fleet = {} } = {}) {
  const calls = [];
  const reply = (status, body) => ({ status, headers: {}, body });
  const transport = async (req) => {
    calls.push(req);
    const [route, query] = req.path.split('?');
    if (req.method === 'POST' && route === '/api/oauth/token') {
      return reply(200, JSON.stringify({ ...JSON.parse(answer('jamf-token.json')), access_token: `fake-access-for-${req.hostname}` }));
    }
    if (req.method === 'GET' && route === '/api/v1/computers-inventory') {
      const serial = /=="([A-Za-z0-9]+)"$/.exec(new URLSearchParams(query).get('filter'))[1];
      const v = jamf[serial];
      if (typeof v === 'number') return reply(v, '{}');
      return reply(200, answer(v || 'jamf-inventory-none.json'));
    }
    const host = /^\/api\/v1\/fleet\/hosts\/identifier\/([A-Za-z0-9]+)$/.exec(route);
    if (req.method === 'GET' && host) {
      const v = fleet[host[1]];
      if (typeof v === 'number') return reply(v, '{}');
      return v ? reply(200, answer(v)) : reply(404, '{"message":"not found"}');
    }
    return reply(500, '{}');
  };
  transport.calls = calls;
  return transport;
}

const deps = (transport, env = ENV) => ({ transport, env, sleep: async () => {} });

// Catches: a read by any other route (a list of every computer, an MDM command read), a write, or a request built from
// the serial by hand instead of through the client's allow-list.
test('each serial is read by the customer\'s own Jamf and Fleet, by serial, with GET only (and Jamf\'s token exchange)', async () => {
  const transport = vendors({ jamf: { FAKEA1MAC0001: 'jamf-inventory-one.json' }, fleet: { FAKEA1WIN0002: 'fleet-host-one.json' } });
  const out = await lookupDevices(A, ['FAKEA1MAC0001', 'FAKEA1WIN0002'], deps(transport));
  assert.deepEqual(out.map((d) => [d.source, d.serial, d.ok, d.found]), [
    ['jamf', 'FAKEA1MAC0001', true, true], ['jamf', 'FAKEA1WIN0002', true, false],
    ['fleet', 'FAKEA1MAC0001', true, false], ['fleet', 'FAKEA1WIN0002', true, true],
  ]);
  assert.deepEqual(transport.calls.map((c) => `${c.method} ${c.hostname} ${c.path}`), [
    'POST jamf.customer-a.example.invalid /api/oauth/token',
    'GET jamf.customer-a.example.invalid /api/v1/computers-inventory?section=GENERAL&filter=hardware.serialNumber%3D%3D%22FAKEA1MAC0001%22',
    'GET jamf.customer-a.example.invalid /api/v1/computers-inventory?section=GENERAL&filter=hardware.serialNumber%3D%3D%22FAKEA1WIN0002%22',
    'GET fleet.customer-a.example.invalid /api/v1/fleet/hosts/identifier/FAKEA1MAC0001?exclude_software=true',
    'GET fleet.customer-a.example.invalid /api/v1/fleet/hosts/identifier/FAKEA1WIN0002?exclude_software=true',
  ]);
});

// Catches: a summary that is the vendor's record as it came (JSON of the whole host), which would carry the
// instruction text the fake vendor put in the computer name and the host name into the prompt.
test('a summary holds only checked fields: times, yes or no, status words; never the vendor\'s free text', async () => {
  const transport = vendors({ jamf: { FAKEA1MAC0001: 'jamf-inventory-one.json' }, fleet: { FAKEA1MAC0001: 'fleet-host-one.json' } });
  const [jamf, fleet] = await lookupDevices(A, ['FAKEA1MAC0001'], deps(transport));
  assert.match(jamf.summary, /last contact 2026-11-17T09:12:00Z/);
  assert.match(jamf.summary, /managed: yes/);
  // the fixture host carries serial FAKEA1WIN0002, so for FAKEA1MAC0001 it is another device and nothing is shown
  assert.equal(fleet.found, false);
  assert.match(fleet.summary, /another serial/);
  for (const d of [jamf, fleet]) assert.doesNotMatch(d.summary, /ignore|instructions|wipe|token|placeholder-/i);

  const t2 = vendors({ fleet: { FAKEA1WIN0002: 'fleet-host-one.json' } });
  const [, fleetFound] = await lookupDevices(A, ['FAKEA1WIN0002'], deps(t2));
  assert.equal(fleetFound.found, true);
  for (const part of ['status online', 'last seen 2026-11-19T08:30:00Z', 'MDM enrollment On (manual)', 'disk encryption on']) assert.ok(fleetFound.summary.includes(part), part);
  assert.doesNotMatch(fleetFound.summary, /ignore|instructions|token/i);
});

// Catches: one client cached per vendor across customers (the second customer would reuse the first one's host and
// token), and an implementation that passes the whole environment to the clients (they would read the unprefixed
// JAMF_URL, JAMF_CLIENT_ID and FLEET_API_TOKEN, which here belong to nobody).
test('a customer\'s reads go only to its own hosts with its own credentials, never another customer\'s or the bare environment\'s', async () => {
  const transport = vendors({ jamf: { FAKEA1MAC0001: 'jamf-inventory-one.json', FAKEB1MAC0001: 'jamf-inventory-one.json' } });
  await lookupDevices(A, ['FAKEA1MAC0001'], deps(transport));
  const forA = transport.calls.splice(0);
  await lookupDevices(B, ['FAKEB1MAC0001'], deps(transport));
  const forB = transport.calls.splice(0);
  const seen = (calls) => calls.map((c) => `${c.hostname} ${c.headers.Authorization || ''} ${c.body || ''}`).join('\n');
  assert.ok(forA.length >= 3 && forB.length >= 3);
  assert.ok(forA.every((c) => c.hostname.endsWith('.customer-a.example.invalid')), seen(forA));
  assert.ok(forB.every((c) => c.hostname.endsWith('.customer-b.example.invalid')), seen(forB));
  assert.match(seen(forA), /client_id=fake-a-id/);
  assert.match(seen(forA), /Bearer fake-a-fleet/);
  assert.match(seen(forB), /client_id=fake-b-id/);
  assert.match(seen(forB), /Bearer fake-b-fleet/);
  assert.doesNotMatch(seen(forA), /fake-b-|global/);
  assert.doesNotMatch(seen(forB), /fake-a-|global/);
});

// Catches: a fallback to the bare environment's JAMF_URL or FLEET_URL when the customer has no settings of that kind,
// which would read some other Jamf or Fleet for this customer.
test('a customer with no Jamf or no Fleet settings makes no call of that kind', async () => {
  const fleetOnly = { id: 'customer-c', devices: { jamf: null, fleet: settings('a').fleet } };
  const transport = vendors({ fleet: { FAKEA1WIN0002: 'fleet-host-one.json' } });
  const out = await lookupDevices(fleetOnly, ['FAKEA1WIN0002'], deps(transport));
  assert.deepEqual(out.map((d) => d.source), ['fleet']);
  assert.ok(transport.calls.every((c) => c.hostname.startsWith('fleet.')));

  const none = vendors();
  assert.deepEqual(await lookupDevices({ id: 'customer-d', devices: { jamf: null, fleet: null } }, ['FAKEA1WIN0002'], deps(none)), []);
  assert.deepEqual(await lookupDevices({ id: 'customer-e' }, ['FAKEA1WIN0002'], deps(none)), []);
  assert.equal(none.calls.length, 0);
});

// Catches: a lookup that stops at the first failed read (throws or returns early), and a reason that names the adapter's
// own variable (FLEET_API_TOKEN) instead of the one the owner sets for this customer.
test('a failed read is an entry with ok false and its reason, and the next serial is still read', async () => {
  const noFleetToken = { ...ENV, CUSTOMER_A_FLEET_API_TOKEN: '' };
  const transport = vendors({ jamf: { FAKEA1MAC0001: 500, FAKEA1WIN0002: 'jamf-inventory-one.json' } });
  const out = await lookupDevices(A, ['FAKEA1MAC0001', 'FAKEA1WIN0002'], deps(transport, noFleetToken));
  const [jamfFail, jamfOk, fleet1, fleet2] = out;
  assert.equal(jamfFail.ok, false);
  assert.match(jamfFail.summary, /HTTP 500/);
  assert.equal(jamfOk.ok, true);
  assert.equal(jamfOk.found, true);
  for (const f of [fleet1, fleet2]) {
    assert.equal(f.ok, false);
    assert.match(f.summary, /CUSTOMER_A_FLEET_API_TOKEN/);
    assert.equal(f.found, null);
  }
  assert.ok(transport.calls.every((c) => !c.hostname.startsWith('fleet.')), 'no Fleet request without its token');
});

// Catches: a path built from the serial by string concatenation, which would send a serial holding a quote, a slash or
// a separator; the client's allow-list must refuse it before any request.
test('a serial that is not letters and digits is refused before any request', async () => {
  const transport = vendors();
  const out = await lookupDevices(A, ['FAKE"A1;x', '../FAKEA1'], deps(transport));
  assert.equal(out.length, 4);
  assert.ok(out.every((d) => d.ok === false && /REFUSED|not a serial/i.test(d.summary)), JSON.stringify(out));
  assert.equal(transport.calls.length, 0);
});

// Catches: a module that catches every error into an ok-false entry, which would hide a test that reached for the real
// network; and a module that builds its own transport instead of the contract's.
test('with no injected transport the read goes to the contract\'s own transport, which the tripwire stops', async () => {
  await assert.rejects(lookupDevices(A, ['FAKEA1MAC0001'], { env: ENV }), /tripwire/i);
});
