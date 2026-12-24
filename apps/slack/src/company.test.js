'use strict';
require('../../../scripts/adapters/socket-tripwire.js');
// company.test.js: an invented company given as one folder (batch 16, task 24; apps/slack/DESIGN.md). The folder becomes
// a customer entry, a fake MDM transport behind the real Jamf and Fleet adapters, and the setup text. Every company here
// is a temporary folder written by fakes.js companyFolder, with invented names and placeholder domains only.
// Run: node --test apps/slack/src/company.test.js

const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');

const { loadCompany } = require('./company.js');
const { ConfigError } = require('./config.js');
const { runLookups } = require('./lookups.js');
const { guidesFor } = require('./guides.js');
const { companyFolder } = require('./fakes.js');

const made = [];
test.after(() => { for (const d of made) fs.rmSync(d, { recursive: true, force: true }); });
function tmp() {
  const d = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'aegis-slack-company-')));
  made.push(d);
  return d;
}

// Wrong implementation it catches: a transport that answers any serial with the one record it holds (replay.js vendors()
// checks the path with includes, so a serial that only contains another one matches), a lookup by plain key so a serial
// named "constructor" reads Object's own constructor as a record, a Jamf miss answered 404 (a failed read instead of "no
// record"), and a call that is not kept.
test('a company folder becomes a customer entry, and its fake MDM answers its own serials through the real adapters', async () => {
  const dir = companyFolder(tmp(), 'A', (f) => {
    f['directory.json'].U0SIMA03 = { account: 'cedar@[@Aegion_DOMAIN]', display: 'Cedar', deviceSerials: ['NOMDM0001', 'XSIMA0001X', 'constructor'] };
    return f;
  });
  const { customer, transport, setup } = loadCompany(dir);
  assert.deepEqual({ ...customer, company: undefined }, {
    id: 'company-a', teamId: 'T0SIMA01', helpChannels: ['C0SIMAHELP'], itChannel: 'C0SIMAIT', guidesDir: path.join(dir, 'guides'),
    directory: { kind: 'fake', file: path.join(dir, 'directory.json') },
    devices: { jamf: { host: 'jamf.company-a.simulated.invalid', envPrefix: 'SIMULATED_COMPANY_A_' }, fleet: { host: 'fleet.company-a.simulated.invalid', envPrefix: 'SIMULATED_COMPANY_A_' } },
    company: undefined,
  });
  assert.equal(customer.company.label, 'Test company A');
  assert.equal(customer.company.stack, 'microsoft');
  assert.equal(customer.company.dir, dir);
  assert.equal(customer.company.devicesFile, path.join(dir, 'devices.json'));
  assert.match(setup, /^An invented company A on \[@Aegion_DOMAIN\]/);
  assert.equal(customer.company.setup, setup);
  assert.equal(customer.company.lookupDeps.transport, transport);

  // the person with a serial in both MDMs: three ok reads, each found
  const one = await runLookups({ customer, slackUserId: 'U0SIMA01' }, customer.company.lookupDeps);
  assert.deepEqual(one.log.map((e) => [e.kind, e.query, e.ok, e.found]), [['directory', 'U0SIMA01', true, true], ['jamf', 'SIMA0001', true, true], ['fleet', 'SIMA0001', true, true]]);
  assert.match(one.log[1].summary, /last contact 2026-12-01T09:00:00Z; managed: yes/);
  assert.match(one.log[2].summary, /status online; last seen 2026-12-12T09:00:00Z; MDM enrollment On \(automatic\); disk encryption on/);
  assert.deepEqual(transport.calls, [
    'POST jamf.company-a.simulated.invalid /api/oauth/token',
    `GET jamf.company-a.simulated.invalid /api/v1/computers-inventory?section=GENERAL&filter=${encodeURIComponent('hardware.serialNumber=="SIMA0001"')}`,
    'GET fleet.company-a.simulated.invalid /api/v1/fleet/hosts/identifier/SIMA0001?exclude_software=true',
  ]);

  // serials in no MDM: each read runs and finds nothing (Jamf: an empty list, as Jamf answers; Fleet: 404)
  const none = await runLookups({ customer, slackUserId: 'U0SIMA03' }, customer.company.lookupDeps);
  assert.deepEqual(none.log.slice(1).map((e) => [e.kind, e.query, e.ok, e.found]), [
    ['jamf', 'NOMDM0001', true, false], ['jamf', 'XSIMA0001X', true, false], ['jamf', 'constructor', true, false],
    ['fleet', 'NOMDM0001', true, false], ['fleet', 'XSIMA0001X', true, false], ['fleet', 'constructor', true, false],
  ]);
  assert.match(none.log[1].summary, /no computer record for serial NOMDM0001/);
  assert.match(none.log[4].summary, /no host for serial NOMDM0001/);

  // anything else: 404, and kept
  for (const req of [
    { method: 'GET', hostname: 'jamf.company-a.simulated.invalid', path: '/api/v1/computers-inventory-detail/1' },
    { method: 'GET', hostname: 'other.example.invalid', path: '/api/v1/fleet/hosts/identifier/SIMA0001' },
    { method: 'GET', hostname: 'jamf.company-a.simulated.invalid', path: '/api/v1/fleet/hosts/identifier/SIMA0001' },
    { method: 'POST', hostname: 'fleet.company-a.simulated.invalid', path: '/api/v1/fleet/hosts/identifier/SIMA0001' },
    { method: 'GET', hostname: 'jamf.company-a.simulated.invalid', path: '/api/v1/computers-inventory?filter=general.name%3D%3D%22placeholder-mac%22' },
  ]) {
    const before = transport.calls.length;
    assert.equal((await transport(req)).status, 404, `${req.method} ${req.hostname} ${req.path}`);
    assert.equal(transport.calls.length, before + 1);
  }
});

// Wrong implementation it catches: a loader that fills a gap with a default (no devices.json read as "no MDM", a missing
// stack read as Microsoft), one that accepts a real-looking address in the fake directory, and a refusal that does not
// say which file or field is wrong.
test('a folder that breaks the format is refused, naming the file and the field', () => {
  const cases = [
    [(f) => { f['company.json'] = undefined; return f; }, /company\.json: cannot be read/],
    [(f) => { f['company.json'] = '{ not json'; return f; }, /company\.json: not valid JSON/],
    [(f) => { f['company.json'] = []; return f; }, /company\.json must hold one JSON object/],
    [(f) => { f['devices.json'] = undefined; return f; }, /devices\.json: cannot be read/],
    [(f) => { f['directory.json'] = undefined; return f; }, /directory\.json: cannot be read/],
    [(f) => { f.guides = undefined; return f; }, /guides\/ .*not a folder/],
    [(f) => { delete f['company.json'].stack; return f; }, /company\.json: stack must be microsoft or google/],
    [(f) => { f['company.json'].stack = 'apple'; return f; }, /company\.json: stack must be microsoft or google/],
    [(f) => { f['company.json'].id = 'a b'; return f; }, /company\.json: id /],
    [(f) => { f['company.json'].teamId = 't0lower'; return f; }, /company\.json: teamId /],
    [(f) => { delete f['company.json'].helpChannel; return f; }, /company\.json: helpChannel /],
    [(f) => { f['company.json'].itChannel = 7; return f; }, /company\.json: itChannel /],
    [(f) => { f['company.json'].label = ' '; return f; }, /company\.json: label /],
    [(f) => { f['company.json'].setup = ''; return f; }, /company\.json: setup /],
    [(f) => { delete f['company.json'].note; return f; }, /company\.json: note /],
    [(f) => { f['directory.json'] = []; return f; }, /directory\.json must hold one JSON object/],
    [(f) => { f['directory.json'].someone = { account: 'x@[@Aegion_DOMAIN]', display: 'X', deviceSerials: [] }; return f; }, /directory\.json: "someone" is not a Slack user id/],
    [(f) => { f['directory.json'].U0SIMA01.account = 'ash@example.com'; return f; }, /directory\.json: U0SIMA01\.account must be <handle>@\[@Aegion_DOMAIN\]/],
    [(f) => { f['directory.json'].U0SIMA01.display = ''; return f; }, /directory\.json: U0SIMA01\.display /],
    [(f) => { f['directory.json'].U0SIMA01.deviceSerials = 'SIMA0001'; return f; }, /directory\.json: U0SIMA01\.deviceSerials /],
    [(f) => { f['directory.json'].U0SIMA01.deviceSerials = ['../x']; return f; }, /directory\.json: U0SIMA01\.deviceSerials /],
    [(f) => { delete f['devices.json'].fleet; return f; }, /devices\.json: fleet must be an object/],
    [(f) => { f['devices.json'].jamf = []; return f; }, /devices\.json: jamf must be an object/],
    [(f) => { f['devices.json'].jamf['bad serial'] = {}; return f; }, /devices\.json: jamf\."bad serial" is not a serial number/],
    [(f) => { f['devices.json'].fleet.SIMA0001 = 'online'; return f; }, /devices\.json: fleet\.SIMA0001 must be an object/],
  ];
  for (const [change, words] of cases) {
    const dir = companyFolder(tmp(), 'A', change);
    assert.throws(() => loadCompany(dir), (e) => e instanceof ConfigError && words.test(e.message), `expected a refusal matching ${words}`);
  }
  assert.throws(() => loadCompany('relative/company'), (e) => e instanceof ConfigError && /absolute path/.test(e.message));
});

// Wrong implementation it catches: a loader that needs at least one guide page, or a guide search that fails on an empty
// folder, so a company with no guides cannot be worked at all.
test('a company with no guides loads, and its guide search finds nothing', () => {
  const dir = companyFolder(tmp(), 'A', (f) => { f.guides = {}; return f; });
  const { customer } = loadCompany(dir);
  assert.deepEqual(fs.readdirSync(customer.guidesDir), []);
  assert.deepEqual(guidesFor(customer).find(['printer', 'queue'], { max: 3 }), []);
});

// Wrong implementation it catches: a company folder read as guides only because a file is missing, one that says
// guidesOnly with people or devices beside it, which would sit there unread, and an ordinary company's devices.json that
// holds only null let past its check.
test('a guides-only company folder: no directory, no devices, no fake MDM; half of each is refused', () => {
  const only = (more = {}) => (f) => { f['company.json'].guidesOnly = true; f['directory.json'] = undefined; f['devices.json'] = undefined; return Object.assign(f, more); };
  const { customer, transport } = loadCompany(companyFolder(tmp(), 'A', only()));
  assert.deepEqual([customer.guidesOnly, customer.directory, customer.devices, customer.company.devicesFile, customer.company.lookupDeps, transport], [true, null, { jamf: null, fleet: null }, null, null, null]);
  for (const [change, words] of [
    [only({ 'directory.json': {} }), /guidesOnly is true.*also holds directory\.json; take it out/],
    [only({ 'devices.json': {} }), /also holds devices\.json; take it out/],
    [(f) => { f['company.json'].guidesOnly = true; return f; }, /also holds directory\.json and devices\.json; take them out/],
    [(f) => { f['company.json'].guidesOnly = 'yes'; return f; }, /company\.json: guidesOnly must be true or false/],
    [(f) => { f['directory.json'] = undefined; f['devices.json'] = undefined; return f; }, /directory\.json: cannot be read/],
    [(f) => { f['devices.json'] = 'null'; return f; }, /devices\.json must hold one JSON object/],
  ]) assert.throws(() => loadCompany(companyFolder(tmp(), 'A', change)), (e) => e instanceof ConfigError && words.test(e.message), String(words));
});
