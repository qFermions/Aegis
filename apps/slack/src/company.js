'use strict';
// company.js: an invented company given as one folder (batch 16, task 24; apps/slack/DESIGN.md).
//
// loadCompany(dir) -> { customer, transport, setup }. The folder holds company.json ({ id, label, stack, teamId,
// helpChannel, itChannel, setup, note }), directory.json (batch 15's fake directory: Slack user id to { account,
// display, deviceSerials }, every account <handle>@[@Aegion_DOMAIN]), devices.json ({ jamf: { serial: one
// computers-inventory result }, fleet: { serial: one host } }) and guides/. customer has loadConfig's customer shape, its
// devices pointed at a fake Jamf and Fleet host, plus customer.company: { dir, label, stack, setup, devicesFile,
// lookupDeps }. lookupDeps ({ transport, env, sleep }) is what runLookups takes for this customer only: transport is this
// folder's own fake MDM, a data-driven replay.js vendors() that keeps every call, and env holds made-up credentials under
// one prefix, so the real Jamf and Fleet clients run and reach nothing else. A folder that breaks the format is refused
// with a ConfigError naming the file and the field; nothing is filled in by default.
// company.json may also hold "guidesOnly": true: a company with guides and nothing else (guides-only.js). Its folder holds
// no directory.json and no devices.json (either is refused), and its transport, lookupDeps and devicesFile are null.

const fs = require('node:fs');
const path = require('node:path');

const { ConfigError, SLACK_ID, CUSTOMER_ID } = require('./config.js');
const { USER_ID } = require('./identity.js');
const { SERIAL } = require('./devices.js');
const jamf = require('../../../scripts/adapters/jamf-client.js');
const fleet = require('../../../scripts/adapters/fleet-client.js');

// one envPrefix and one pair of fake hosts per company, from its id: loadConfig refuses one envPrefix or host for two
// customers (batch 15 code review r1 F1). shortcut: the id is cut to 30 characters, so two ids alike that far collide and
// are refused at load; give them a longer distinct start if that is ever seen.
const idPart = (id) => String(id).slice(0, 30);
const hostsOf = (id) => { const s = idPart(id).toLowerCase().replace(/_/g, '-'); return { jamf: `jamf.${s}.simulated.invalid`, fleet: `fleet.${s}.simulated.invalid` }; };
const prefixOf = (id) => `SIMULATED_${idPart(id).toUpperCase().replace(/-/g, '_')}_`;
const ACCOUNT = /^[A-Za-z0-9][A-Za-z0-9._-]{0,63}@\[@Aegion_DOMAIN\]$/;
const STACK = /^(?:microsoft|google)$/;
const JAMF_FILTER = /^hardware\.serialNumber=="([A-Za-z0-9]{4,40})"$/;
const FLEET_ROUTE = /^\/api\/v1\/fleet\/hosts\/identifier\/([A-Za-z0-9]{4,40})$/;

const fail = (message) => { throw new ConfigError(message); };
const isObject = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
// own keys only: a serial such as "constructor" is not a record
const own = (map, key) => (Object.hasOwn(map, key) ? map[key] : null);

// The fake Jamf and Fleet: the token exchange, Jamf's inventory by its serial filter (an empty list when no record, as
// Jamf answers), Fleet's host by identifier (404 when none, as Fleet answers), and 404 for anything else.
function fakeMdm(devices, hosts) {
  const calls = [];
  const reply = (status, body) => ({ status, headers: {}, body: JSON.stringify(body) });
  const transport = async (req) => {
    calls.push(`${req.method} ${req.hostname} ${req.path}`);
    const [route, query = ''] = String(req.path).split('?');
    if (req.hostname === hosts.jamf && req.method === 'POST' && route === '/api/oauth/token') return reply(200, { access_token: 'simulated-' + 'access', token_type: 'Bearer', expires_in: 1200 });
    if (req.hostname === hosts.jamf && req.method === 'GET' && route === '/api/v1/computers-inventory') {
      const m = JAMF_FILTER.exec(new URLSearchParams(query).get('filter') || '');
      const record = m && own(devices.jamf, m[1]);
      if (m) return reply(200, { totalCount: record ? 1 : 0, results: record ? [record] : [] });
    }
    const f = FLEET_ROUTE.exec(route);
    const host = f && own(devices.fleet, f[1]);
    if (req.hostname === hosts.fleet && req.method === 'GET' && host) return reply(200, { host });
    return reply(404, { message: 'not found' });
  };
  transport.calls = calls;
  return transport;
}

function readJson(dir, name) {
  let text;
  try { text = fs.readFileSync(path.join(dir, name), 'utf8'); } catch (e) { return fail(`${name}: cannot be read (${e.code || 'error'})`); }
  try { return JSON.parse(text); } catch { return fail(`${name}: not valid JSON`); }
}

function checkCompany(c) {
  if (!isObject(c)) fail('company.json must hold one JSON object');
  const field = (k, ok, what) => { if (!ok(c[k])) fail(`company.json: ${k} ${what}`); };
  const text = (v) => typeof v === 'string' && v.trim() !== '';
  field('id', (v) => typeof v === 'string' && CUSTOMER_ID.test(v), 'must be letters, digits, - or _');
  field('label', text, 'must be a name');
  field('stack', (v) => typeof v === 'string' && STACK.test(v), 'must be microsoft or google');
  for (const k of ['teamId', 'helpChannel', 'itChannel']) field(k, (v) => typeof v === 'string' && SLACK_ID.test(v), 'must be a Slack id (capital letters and digits)');
  field('setup', text, 'must be the text of what the company runs');
  field('note', (v) => typeof v === 'string', 'must be a string');
  field('guidesOnly', (v) => v === undefined || typeof v === 'boolean', 'must be true or false (no quotes); leave it out for a company with a directory');
}

function checkDirectory(people) {
  if (!isObject(people)) fail('directory.json must hold one JSON object of people keyed by Slack user id');
  for (const [id, p] of Object.entries(people)) {
    if (!USER_ID.test(id)) fail(`directory.json: ${JSON.stringify(id)} is not a Slack user id`);
    if (!isObject(p)) fail(`directory.json: ${id} must be an object`);
    if (typeof p.account !== 'string' || !ACCOUNT.test(p.account)) fail(`directory.json: ${id}.account must be <handle>@[@Aegion_DOMAIN]`);
    if (typeof p.display !== 'string' || p.display.trim() === '') fail(`directory.json: ${id}.display must be a first name`);
    if (!Array.isArray(p.deviceSerials) || !p.deviceSerials.every((s) => typeof s === 'string' && SERIAL.test(s))) fail(`directory.json: ${id}.deviceSerials must be a list of serial numbers`);
  }
}

function checkDevices(devices) {
  if (!isObject(devices)) fail('devices.json must hold one JSON object');
  for (const kind of ['jamf', 'fleet']) {
    if (!isObject(devices[kind])) fail(`devices.json: ${kind} must be an object of records keyed by serial number`);
    for (const [serial, record] of Object.entries(devices[kind])) {
      if (!SERIAL.test(serial)) fail(`devices.json: ${kind}.${JSON.stringify(serial)} is not a serial number`);
      if (!isObject(record)) fail(`devices.json: ${kind}.${serial} must be an object`);
    }
  }
}

function loadCompany(dir) {
  if (typeof dir !== 'string' || !path.isAbsolute(dir)) fail('the company folder must be an absolute path');
  const at = path.resolve(dir);
  const c = readJson(at, 'company.json');
  checkCompany(c);
  let devices = null;
  if (c.guidesOnly) {
    const extra = ['directory.json', 'devices.json'].filter((name) => fs.existsSync(path.join(at, name)));
    if (extra.length) fail(`company.json: guidesOnly is true, so nothing is looked up for this company, but the folder also holds ${extra.join(' and ')}; take ${extra.length > 1 ? 'them' : 'it'} out, or take guidesOnly out`);
  } else {
    checkDirectory(readJson(at, 'directory.json'));
    devices = readJson(at, 'devices.json');
    checkDevices(devices);
  }
  const guidesDir = path.join(at, 'guides');
  let folder = false;
  try { folder = fs.statSync(guidesDir).isDirectory(); } catch { /* missing */ }
  if (!folder) fail('guides/ is missing or not a folder');

  if (c.guidesOnly) {
    const company = { dir: at, label: c.label, stack: c.stack, setup: c.setup, devicesFile: null, lookupDeps: null };
    return { customer: { id: c.id, teamId: c.teamId, helpChannels: [c.helpChannel], itChannel: c.itChannel, guidesDir, guidesOnly: true, directory: null, devices: { jamf: null, fleet: null }, company }, transport: null, setup: c.setup };
  }
  const hosts = hostsOf(c.id);
  const prefix = prefixOf(c.id);
  const transport = fakeMdm(devices, hosts);
  const env = Object.fromEntries([...jamf.SPEC.credentials, ...fleet.SPEC.credentials].map((name) => [prefix + name, 'simulated']));
  const customer = {
    id: c.id, teamId: c.teamId, helpChannels: [c.helpChannel], itChannel: c.itChannel, guidesDir,
    directory: { kind: 'fake', file: path.join(at, 'directory.json') },
    devices: { jamf: { host: hosts.jamf, envPrefix: prefix }, fleet: { host: hosts.fleet, envPrefix: prefix } },
    company: { dir: at, label: c.label, stack: c.stack, setup: c.setup, devicesFile: path.join(at, 'devices.json'), lookupDeps: { transport, env, sleep: async () => {} } },
  };
  return { customer, transport, setup: c.setup };
}

module.exports = { loadCompany };
