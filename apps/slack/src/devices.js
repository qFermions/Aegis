'use strict';
// devices.js: the asker's devices, read by serial number through the existing read-only Jamf and Fleet clients
// (apps/slack/DESIGN.md; scripts/adapters/README.md). Aegis advises; humans execute: the clients hold GET routes only
// (and Jamf's token exchange), so nothing here can write.
//
// lookupDevices(customer, serials, deps) -> [{ source: 'jamf' | 'fleet', serial, ok, found, summary, values? }], all Jamf
// reads first, then all Fleet reads. values, on a found record only: the summary's own checked fields (null where not
// shown) and the platform word, which a stated value is compared with (claims.js). A customer's settings: devices.jamf and devices.fleet, each null or
// { host, envPrefix }. The client sees only that host and the credentials named with that prefix
// (CUSTOMER_A_JAMF_CLIENT_ID stands for JAMF_CLIENT_ID), so it can reach no other customer and nothing from the bare
// environment. A customer with no settings of a kind makes no call of that kind. deps: env (default process.env),
// transport (a fake in tests; otherwise the contract's own, which the tripwire stops in tests), sleep, now.
//
// A summary is built from checked fields only (times, yes or no, status words): the vendor's free text (a computer or
// host name) never reaches it, so it never reaches the prompt.
// shortcut: Jamf is read by its serial filter in one GENERAL read, without the HARDWARE read jamf-client's read-backs
// use to confirm the serial on the record; add it if a summary is ever used as proof of a change.

const { createClient } = require('../../../scripts/adapters/readonly-contract.js');
const { cliDeps } = require('../../../scripts/adapters/cli-support.js');
const jamf = require('../../../scripts/adapters/jamf-client.js');
const fleet = require('../../../scripts/adapters/fleet-client.js');

const SERIAL = /^[A-Za-z0-9]{4,40}$/;
const PREFIX = /^[A-Z][A-Z0-9_]{0,40}_$/;
const TIME = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d{1,9})?)?(?:Z|[+-]\d{2}:\d{2})$/;
const STATUS = /^(?:new|online|offline|mia|missing)$/;
const PLATFORM = /^[a-z]{2,20}$/;
const ENROLLMENT = /^On(?: \((?:manual|automatic|personal)\))?$|^Off$|^Pending$/;

const isObject = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
const time = (v) => (typeof v === 'string' && TIME.test(v) && Number.isFinite(Date.parse(v)) ? v : 'not shown');
const yesNo = (v) => (v === true ? 'yes' : v === false ? 'no' : 'not shown');
const onOff = (v) => (v === true ? 'on' : v === false ? 'off' : 'not shown');
const word = (v, re) => (typeof v === 'string' && re.test(v) ? v : 'not shown');
// the same checked field as a value for claims.js: null where the summary says "not shown"
const kept = (shown) => (shown === 'not shown' ? null : shown);
const flag = (v) => (typeof v === 'boolean' ? v : null);

function jamfSummary(data, serial) {
  const list = isObject(data) && Array.isArray(data.results) ? data.results : null;
  if (!list) return { ok: false, found: null, summary: `Jamf: the answer for serial ${serial} holds no results list, so nothing is shown` };
  if (list.length === 0) return { found: false, summary: `Jamf: no computer record for serial ${serial}` };
  if (list.length > 1) return { ok: false, found: null, summary: `Jamf: ${list.length} computer records match serial ${serial}, so none is shown` };
  const g = isObject(list[0]) && isObject(list[0].general) ? list[0].general : {};
  const managed = isObject(g.remoteManagement) ? g.remoteManagement.managed : undefined;
  return { found: true, summary: `Jamf: one computer record for serial ${serial}; last contact ${time(g.lastContactTime)}; managed: ${yesNo(managed)}`,
    values: { lastContact: kept(time(g.lastContactTime)), managed: flag(managed) } };
}

function fleetSummary(data, serial) {
  const h = isObject(data) && isObject(data.host) ? data.host : null;
  if (!h) return { ok: false, found: null, summary: `Fleet: the answer for serial ${serial} holds no host, so nothing is shown` };
  // Fleet resolves an identifier as a serial, a UUID or a host name: a host carrying another serial is another device
  if (typeof h.hardware_serial === 'string' && h.hardware_serial.toUpperCase() !== serial.toUpperCase()) {
    return { found: false, summary: `Fleet: the host returned for serial ${serial} carries another serial, so nothing is shown` };
  }
  const mdm = isObject(h.mdm) ? h.mdm : {};
  return { found: true, summary: `Fleet: host for serial ${serial}; status ${word(h.status, STATUS)}; last seen ${time(h.seen_time)}; MDM enrollment ${word(mdm.enrollment_status, ENROLLMENT)}; disk encryption ${onOff(h.disk_encryption_enabled)}`,
    values: { status: kept(word(h.status, STATUS)), lastSeen: kept(time(h.seen_time)), enrollment: kept(word(mdm.enrollment_status, ENROLLMENT)), encryption: flag(h.disk_encryption_enabled), platform: kept(word(h.platform, PLATFORM)) } };
}

const SOURCES = [
  { source: 'jamf', label: 'Jamf', spec: jamf.SPEC, summarise: jamfSummary,
    read: (client, serial) => client.get('inventory', {}, { section: 'GENERAL', filter: `hardware.serialNumber=="${serial}"` }) },
  { source: 'fleet', label: 'Fleet', spec: fleet.SPEC, summarise: fleetSummary,
    read: (client, serial) => client.get('hostByIdentifier', { identifier: serial }),
    notFound: (res) => res.state === 'HTTP_ERROR' && res.status === 404 },
];

// The environment one client sees: its host, and its credentials read (when the contract asks) from the variables named
// with the customer's prefix. Nothing else is in it.
function envFor(spec, settings, source) {
  const view = { [spec.host.env]: settings.host };
  for (const name of spec.credentials) Object.defineProperty(view, name, { enumerable: true, get: () => source[settings.envPrefix + name] });
  return view;
}

async function readOne(entry, client, serial, prefix) {
  if (typeof serial !== 'string' || !SERIAL.test(serial)) return { ok: false, found: null, summary: `${entry.label}: not read, the directory's value is not a serial number` };
  const res = await entry.read(client, serial);
  if (entry.notFound && entry.notFound(res)) return { ok: true, found: false, summary: `${entry.label}: no host for serial ${serial}` };
  if (!res.ok) {
    // the contract's reason names the adapter's variables; the owner sets the customer's prefixed ones
    const reason = String(res.error || 'no reason given').replace(new RegExp(`\\b(${entry.spec.credentials.join('|')})\\b`, 'g'), `${prefix}$1`);
    return { ok: false, found: null, summary: `${entry.label}: the read for serial ${serial} failed (${res.state}): ${reason}` };
  }
  return { ok: true, ...entry.summarise(res.data, serial) };
}

async function lookupDevices(customer, serials, deps = {}) {
  const env = deps.env || process.env;
  const list = Array.isArray(serials) ? serials : [];
  const out = [];
  for (const entry of SOURCES) {
    const settings = customer && isObject(customer.devices) ? customer.devices[entry.source] : null;
    if (!settings) continue;
    if (!PREFIX.test(String(settings.envPrefix))) {
      for (const serial of list) out.push({ source: entry.source, serial, ok: false, found: null, summary: `${entry.label}: not read, the customer's settings carry no valid envPrefix` });
      continue;
    }
    // one client per customer and vendor for this call: nothing is shared with another customer's reads
    const client = createClient(entry.spec, { ...cliDeps(deps, env), env: envFor(entry.spec, settings, env) });
    for (const serial of list) out.push({ source: entry.source, serial, ...await readOne(entry, client, serial, settings.envPrefix) });
  }
  return out;
}

module.exports = { lookupDevices, SERIAL, PREFIX };
