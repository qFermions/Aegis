'use strict';
// config.js: the Slack front door's config file (batch 15, apps/slack/DESIGN.md).
//
// { "stateDir": "<absolute folder outside the repository>", "autoPost": false,
//   "customers": [{ "id", "teamId", "helpChannels": [ids], "itChannel", "guidesDir": "<absolute folder>",
//                   "directory": { "kind": "fake", "file" }, "devices": { "jamf": settings or null, "fleet": settings or null } }] }
// A customer may instead be { "company": "<absolute folder>" } (batch 16): src/company.js reads it, and every check below
// applies to it as to any customer.
// A customer with guides and nothing else says "guidesOnly": true and has no "directory" and no "devices" (guides-only.js):
// nothing is looked up for it. One that says so and has either is refused, and so is one that has neither and does not.
//
// The team id to customer map is the only tenant guard, so a config that could mix two customers is refused: one team id
// or one customer id twice (ids compared with case folded), guides folders that are the same, nested or reached through a
// link, an IT channel that is a help channel (the internal note would land where the asker reads it), one IT channel, one
// help channel or one directory file (by its resolved path, and by device and inode) for two customers, one devices file
// (the same two ways) for two companies, a directory file or the config file inside a guides folder (by resolved path; a guide search would quote its
// people), a state folder inside the repository, and a
// state folder inside or holding a guides folder (a guide search would read the thread records and typed files), and
// one Jamf or one Fleet envPrefix or host (letter case folded) for two customers, or an envPrefix lookupDevices cannot use,
// and a guides, company or state folder that is, holds or is inside a folder of this repository every session reads.
// The guides folder, state folder and "inside a guides folder" compares hold by path and by device and inode (breaker r3
// W1: idsUp below), so another spelling macOS gives one folder counts as that folder.

const fs = require('node:fs');
const path = require('node:path');

const { insideRepo } = require('../../../scripts/ask-aegis.js');
const { REPO_ROOT, isInside, foldCase, effectivePath } = require('../../../scripts/eval/judged/paths.js');
const { PREFIX } = require('./devices.js');
const { ruleUnsafe, formsDiffer } = require('../../../scripts/eval/judged/backends.js');
const { idOf } = require('./guides.js');

class ConfigError extends Error {
  constructor(message) { super(message); this.name = 'ConfigError'; }
}

// Slack ids are capital letters and digits; a customer id names files, so it is a plain name.
const SLACK_ID = /^[A-Z0-9]{2,32}$/;
const CUSTOMER_ID = /^[A-Za-z0-9_-]{1,64}$/;
const fail = (message) => { throw new ConfigError(message); };
// the folders of this repository every session reads: the lanes, the runbooks, the docs and the rules
const SESSION_READS = ['knowledge', '.claude/commands', 'docs/aegis', 'modules'];

function realDir(dir, what) {
  if (typeof dir !== 'string' || !path.isAbsolute(dir)) fail(`${what} must be an absolute path`);
  try {
    if (!fs.statSync(dir).isDirectory()) fail(`${what} is not a folder: ${dir}`);
    return fs.realpathSync(dir);
  } catch (e) {
    if (e instanceof ConfigError) throw e;
    return fail(`${what} does not exist: ${dir}`);
  }
}

// breaker r3 W1: macOS opens one folder under spellings no path compare joins, which realpath keeps as given
// (/System/Volumes/Data<path>, /.nofollow<path>), so a folder is also known by its device and inode: this is the set of
// them for a path and every folder on its way up to the root, along the path as given and as resolved, and a path is
// inside a folder when the set holds that folder's. A path whose nearest existing part has no real path (the
// /.vol/<dev>/<ino> and /.resolve spellings) has no folders to walk, so it is refused.
function idsUp(p, what) {
  let at = path.resolve(p);
  while (!idOf(at) && path.dirname(at) !== at) at = path.dirname(at);
  let real;
  try { real = fs.realpathSync(at); } catch { return fail(`${what} has no real path, so the folders it sits in cannot be checked (a /.vol or /.resolve spelling): ${p}`); }
  const ids = new Set();
  for (const start of [path.resolve(p), real]) {
    for (let d = start; ; d = path.dirname(d)) {
      const id = idOf(d);
      if (id) ids.add(id);
      if (path.dirname(d) === d) break;
    }
  }
  return ids;
}

const FIELDS = ['id', 'teamId', 'helpChannels', 'itChannel', 'guidesDir', 'guidesOnly', 'directory', 'devices'];
function checkCustomer(c, i) {
  const at = `customers[${i}]`;
  if (!c || typeof c !== 'object') fail(`${at} must be an object`);
  // batch 16: a company folder in place of the separate fields (src/company.js), with no field beside it to mix in
  if (c.company !== undefined) {
    const beside = Object.keys(c).filter((k) => k !== 'company');
    if (beside.length) fail(`${at}: a customer with a company folder takes no other field (${beside.join(', ')})`);
    // required here, not at the top: company.js requires this file's checks
    try { return require('./company.js').loadCompany(c.company).customer; } catch (e) { if (e instanceof ConfigError) fail(`${at}: ${e.message}`); throw e; }
  }
  // a misspelled "guidesOnly" would leave an ordinary customer, whose messages run lookups
  const unknown = Object.keys(c).filter((k) => !FIELDS.includes(k));
  if (unknown.length) fail(`${at}: a field the app does not know: ${unknown.join(', ')} (it reads ${FIELDS.join(', ')}, or company alone)`);
  if (typeof c.id !== 'string' || !CUSTOMER_ID.test(c.id)) fail(`${at}: the customer id must be letters, digits, - or _`);
  if (typeof c.teamId !== 'string' || !SLACK_ID.test(c.teamId)) fail(`${at}: the team id must be a Slack id (capital letters and digits)`);
  if (!Array.isArray(c.helpChannels) || !c.helpChannels.length || !c.helpChannels.every((ch) => typeof ch === 'string' && SLACK_ID.test(ch))) fail(`${at}: helpChannels must be a list of Slack channel ids`);
  if (typeof c.itChannel !== 'string' || !SLACK_ID.test(c.itChannel)) fail(`${at}: the IT channel must be a Slack channel id`);
  if (c.guidesOnly !== undefined && typeof c.guidesOnly !== 'boolean') fail(`${at}: guidesOnly must be true or false (no quotes); leave it out for a customer with a directory`);
  if (c.guidesOnly) {
    const extra = ['directory', 'devices'].filter((k) => c[k] !== undefined && c[k] !== null);
    if (extra.length) fail(`${at}: guidesOnly is true, so nothing is looked up for this customer, but it also has ${extra.join(' and ')}; take ${extra.length > 1 ? 'them' : 'it'} out, or take guidesOnly out`);
    return { id: c.id, teamId: c.teamId, helpChannels: [...c.helpChannels], itChannel: c.itChannel, guidesDir: c.guidesDir, guidesOnly: true, directory: null, devices: { jamf: null, fleet: null } };
  }
  const dir = c.directory;
  if (!dir || dir.kind !== 'fake' || typeof dir.file !== 'string' || !dir.file) fail(`${at}: directory must be { "kind": "fake", "file": "<path>" }`);
  const devices = c.devices || {};
  for (const k of ['jamf', 'fleet']) {
    if (devices[k] !== undefined && devices[k] !== null && typeof devices[k] !== 'object') fail(`${at}: devices.${k} must be an object or null`);
    // the shape lookupDevices reads with, checked here too so a config that can read no device never loads (code review r1 F1)
    if (devices[k] && !PREFIX.test(String(devices[k].envPrefix))) fail(`${at}: devices.${k}.envPrefix must be capital letters, digits and _, ending in _ (CUSTOMER_A_)`);
  }
  return { id: c.id, teamId: c.teamId, helpChannels: [...c.helpChannels], itChannel: c.itChannel, guidesDir: c.guidesDir, directory: { kind: 'fake', file: dir.file }, devices: { jamf: devices.jamf || null, fleet: devices.fleet || null } };
}

function loadConfig(file) {
  let text;
  try { text = fs.readFileSync(file, 'utf8'); } catch (e) { return fail(`cannot read the config file (${e.code || 'error'}): ${file}`); }
  let raw;
  try { raw = JSON.parse(text); } catch { return fail(`the config file is not valid JSON: ${file}`); }
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) fail('the config file must hold one JSON object');
  if (raw.autoPost !== undefined && typeof raw.autoPost !== 'boolean') fail('autoPost must be true or false (no quotes); leave it out for false');
  if (typeof raw.stateDir !== 'string' || !path.isAbsolute(raw.stateDir)) fail('the state folder (stateDir) must be an absolute path');
  if (insideRepo(raw.stateDir)) fail('the state folder (stateDir) is inside the Aegis repository; name a folder outside it');
  if (!Array.isArray(raw.customers) || !raw.customers.length) fail('customers must be a list of at least one customer');
  const customers = raw.customers.map(checkCustomer);
  // a guides-only customer has no directory file and no devices file for the checks below to compare
  const withDirectory = customers.filter((c) => c.directory);
  const withDevices = customers.filter((c) => c.company && c.company.devicesFile);

  const seen = (all, what) => {
    const twice = all.find((v, i) => all.indexOf(v) !== i);
    if (twice) fail(`two customers have the same ${what}: ${twice}`);
  };
  // a customer id names its attachment folder, one folder on macOS and Windows whatever its case
  seen(customers.map((c) => c.id.toLowerCase()), 'customer id (letter case aside)');
  seen(customers.map((c) => c.teamId), 'team id');
  seen(customers.map((c) => c.itChannel), 'IT channel');
  seen(customers.flatMap((c) => [...new Set(c.helpChannels)]), 'help channel');
  seen(withDirectory.map((c) => foldCase(effectivePath(c.directory.file))), 'directory file');
  // breaker r1 W2: one company's fake MDM would serve the other's device records
  seen(withDevices.map((c) => foldCase(effectivePath(c.company.devicesFile))), 'devices file');
  // breaker r2 A2, A3: a hard link is one file under two paths that no path compare joins (a real path included); its
  // device and inode name it. A file that cannot be read for them (one not made yet) has none: the compare above holds
  // for it, and a lookup could not read it either
  const sameFile = (files, what) => {
    const ids = files.map((f) => { try { const s = fs.statSync(f, { bigint: true }); return `${s.dev}:${s.ino}`; } catch { return null; } });
    const i = ids.findIndex((id, k) => id !== null && ids.indexOf(id) !== k);
    if (i >= 0) fail(`two customers have the same ${what} (one file under two names): ${files[i]}`);
  };
  sameFile(withDirectory.map((c) => c.directory.file), 'directory file');
  sameFile(withDevices.map((c) => c.company.devicesFile), 'devices file');
  // a vendor's settings name one customer's credentials and tenant (code review r1 F1); one customer's Jamf and Fleet may
  // share a prefix, as their variable names differ
  for (const k of ['jamf', 'fleet']) {
    const set = customers.map((c) => c.devices[k]).filter(Boolean);
    seen(set.map((s) => s.envPrefix), `${k} envPrefix`);
    seen(set.filter((s) => typeof s.host === 'string').map((s) => s.host.toLowerCase()), `${k} host (letter case aside)`);
  }
  const help = new Set(customers.flatMap((c) => c.helpChannels));
  for (const c of customers) if (help.has(c.itChannel)) fail(`the IT channel of ${c.id} is also a help channel; the IT note would be posted where the asker reads it`);
  // compared by real path, so a link to another customer's folder counts as that folder
  const reals = customers.map((c) => foldCase(realDir(c.guidesDir, `the guides folder of ${c.id}`)));
  // and by device and inode (breaker r3 W1), so another spelling of one folder counts as that folder
  const guideIds = customers.map((c) => idOf(c.guidesDir));
  const guidesUp = customers.map((c) => idsUp(c.guidesDir, `the guides folder of ${c.id}`));
  reals.forEach((a, i) => reals.forEach((b, j) => {
    if (i < j && (isInside(a, b) || isInside(b, a) || guidesUp[i].has(guideIds[j]) || guidesUp[j].has(guideIds[i]))) fail(`the guides folders of ${customers[i].id} and ${customers[j].id} are the same folder or one is inside the other`);
  }));
  // breaker fr1 W10: every session of every customer is denied each of these folders whole, so one that is, holds or is inside
  // a folder they read would leave them blind there. The rest of the repository is allowed: the demo companies are in it
  const whole = [['the state folder (stateDir)', raw.stateDir], ...customers.flatMap((c) => [[`the guides folder of ${c.id}`, c.guidesDir], ...(c.company ? [[`the company folder of ${c.id}`, c.company.dir]] : [])])];
  for (const [what, p] of whole) {
    for (const dir of SESSION_READS) {
      const read = path.join(REPO_ROOT, dir);
      const [a, b] = [p, read].map((x) => foldCase(effectivePath(x)));
      if (isInside(a, b) || isInside(b, a) || idsUp(p, what).has(idOf(read)) || idsUp(read, dir).has(idOf(p))) fail(`${what} is, holds or is inside ${dir}/ of the Aegis repository, which every session reads, and every session is denied this folder; name a folder outside the repository: ${p}`);
    }
  }
  // breaker R2-O1: a file every session is denied is no guides page, or a guide search would quote it into the prompt
  const denied = [...withDirectory.map((c) => [`the directory file of ${c.id}`, c.directory.file]), ...withDevices.map((c) => [`the devices file of ${c.id}`, c.company.devicesFile]), ['the config file', file]];
  for (const [what, f] of denied) {
    const at = foldCase(effectivePath(f));
    const up = idsUp(f, what);
    reals.forEach((g, i) => { if (isInside(at, g) || up.has(guideIds[i])) fail(`${what} is inside the guides folder of ${customers[i].id}; a guide search would quote it`); });
  }
  // breaker r1 W3: each of these goes into every session's deny rules, as given and as resolved, and the rule builder
  // refuses a path a rule cannot hold, which would stop every turn; so it is refused here, by name
  const named = [['the state folder (stateDir)', raw.stateDir], ['the config file', file], ...customers.flatMap((c) => [
    ...(c.company ? [[`the company folder of ${c.id}`, c.company.dir]] : []), ...(withDevices.includes(c) ? [[`the devices file of ${c.id}`, c.company.devicesFile]] : []),
    ...(c.directory ? [[`the directory file of ${c.id}`, c.directory.file]] : []), [`the guides folder of ${c.id}`, c.guidesDir]])];
  for (const [what, p] of named) {
    if ([path.resolve(p), effectivePath(p)].some(ruleUnsafe)) fail(`${what} has a path a deny rule cannot hold (* ? [ ] { } ( ), a backslash, a control character or a space at the end, as given or as resolved): ${p}`);
  }
  const state = foldCase(effectivePath(raw.stateDir));
  const stateId = idOf(raw.stateDir);
  const stateUp = idsUp(raw.stateDir, 'the state folder (stateDir)');
  reals.forEach((g, i) => {
    if (isInside(state, g) || isInside(g, state) || stateUp.has(guideIds[i]) || guidesUp[i].has(stateId)) fail(`the state folder (stateDir) and the guides folder of ${customers[i].id} are the same folder or one is inside the other; a guide search would read the thread records`);
  });
  // breaker r3 W3: a name whose letters have an NFC and an NFD spelling opens under every mix of them, which no deny rule
  // names, so the rule builder refuses it and every turn would stop; it is refused here, by name. Checked last, so a config
  // the checks above refuse keeps their message. breaker r4 F2(i): formsDiffer refuses a canonical singleton too.
  for (const [what, p] of named) {
    if ([path.resolve(p), effectivePath(p)].some(formsDiffer)) fail(`${what} has letters with more than one Unicode spelling (it is not already in both NFC and NFD), which no deny rule can hold, as given or as resolved: ${p}`);
  }
  // breaker r3 W4: each guides folder's identity as loaded; the guide search refuses a folder that is no longer it
  customers.forEach((c, i) => { c.guidesId = guideIds[i]; });
  // breaker r4 F3: and each directory and devices file's: a lookup refuses a directory file that is no longer it, and a
  // guide search skips a page that is any of them or this config file, and refuses a folder that is another customer's
  // guides or company folder or the state folder, moved in after load. breaker r5: a company's company.json is skipped too
  withDirectory.forEach((c) => { c.directoryId = idOf(c.directory.file); });
  withDevices.forEach((c) => { c.company.devicesId = idOf(c.company.devicesFile); });
  const pages = [idOf(file), ...customers.flatMap((c) => [c.directoryId, ...(c.company ? [c.company.devicesId, idOf(path.join(c.company.dir, 'company.json'))] : [])])].filter(Boolean);
  customers.forEach((c, i) => {
    c.guidesSkip = pages;
    c.guidesRefuse = [[stateId, 'the state folder'], ...customers.flatMap((o, j) => (j === i ? [] : [[guideIds[j], 'another customer\'s guides folder'], [o.company ? idOf(o.company.dir) : null, 'another customer\'s company folder']]))].filter(([id]) => id);
  });
  // configFile: this file's own path, which every session is denied (it names every customer's folders and files)
  return { stateDir: path.resolve(raw.stateDir), autoPost: raw.autoPost === true, configFile: path.resolve(file), customers };
}

function customerForTeam(config, teamId) {
  return (config && Array.isArray(config.customers) && config.customers.find((c) => c.teamId === teamId)) || null;
}

module.exports = { loadConfig, customerForTeam, ConfigError, SLACK_ID, CUSTOMER_ID };
