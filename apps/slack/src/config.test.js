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

// Breaker W4. Wrong implementation it catches: customer ids compared as typed (cust-a and CUST-A name one attachment folder
// on macOS and Windows); a state folder inside or holding a guides folder, by path or through a link (one customer's guide
// search would quote another asker's typed file); two customers with one IT channel, one help channel or one directory
// file, by path or through a link (one customer's IT note, question or people would reach the other).
test('a config where two customers share a place is refused: case-folded ids, state and guides folders, channels, a directory file', () => {
  const cases = {
    'ids equal when case is folded': [(c) => { c.customers[1].id = 'CUST-A'; return c; }, /same customer id/],
    'a state folder inside a guides folder': [(c, root) => { c.stateDir = path.join(root, 'guides-a', 'state'); return c; }, /state folder/],
    'a state folder holding the guides folders': [(c, root) => { c.stateDir = root; return c; }, /state folder/],
    'a state folder inside a guides folder through a link': [(c, root) => { fs.symlinkSync(path.join(root, 'guides-b'), path.join(root, 'link-to-b')); c.stateDir = path.join(root, 'link-to-b', 'state'); return c; }, /state folder/],
    'one IT channel for two customers': [(c) => { c.customers[1].itChannel = 'C0ITA'; return c; }, /same IT channel/],
    'one help channel for two customers': [(c) => { c.customers[1].helpChannels = ['C0HELPB', 'C0HELPA']; return c; }, /same help channel/],
    'one directory file for two customers': [(c) => { c.customers[1].directory.file = c.customers[0].directory.file; return c; }, /same directory file/],
    'one directory file for two customers through a link': [(c, root) => {
      fs.writeFileSync(path.join(root, 'people.json'), '{}');
      fs.symlinkSync(path.join(root, 'people.json'), path.join(root, 'people-link.json'));
      c.customers[0].directory.file = path.join(root, 'people.json');
      c.customers[1].directory.file = path.join(root, 'people-link.json');
      return c;
    }, /same directory file/],
  };
  const notRefused = Object.entries(cases).filter(([, [change, words]]) => {
    try { loadConfig(setup(change).file); return true; } catch (e) { return !(e instanceof ConfigError && words.test(e.message)); }
  }).map(([name]) => name);
  assert.deepEqual(notRefused, [], 'each of these loaded, or was refused for another reason');
  // still allowed: one customer naming its own help channel twice
  assert.equal(loadConfig(setup((c) => { c.customers[0].helpChannels = ['C0HELPA', 'C0HELPA']; return c; }).file).customers.length, 2);
});

// Breaker R2-O1. Wrong implementation it catches: directory files compared only with each other (the W4 check), so one
// kept as a text page inside a guides folder loads and that customer's guide search quotes the people in it into the
// prompt; or the check made on the path as typed, so the file reached through a link to a guides folder loads; or the
// config file (every customer's folders and files) left out of the check.
test('a directory file or the config file inside a guides folder is refused, also through a link', () => {
  const page = (root, dir, name) => { const f = path.join(root, dir, name); fs.writeFileSync(f, '{}'); return f; };
  const cases = {
    'customer B\'s directory file inside customer A\'s guides folder': [(c, root) => { c.customers[1].directory.file = page(root, 'guides-a', 'people-b.txt'); return c; }, /directory file of cust-b .*guides folder of cust-a/],
    'a customer\'s directory file inside its own guides folder': [(c, root) => { c.customers[0].directory.file = page(root, 'guides-a', 'people-a.txt'); return c; }, /directory file of cust-a .*guides folder of cust-a/],
    'a directory file inside a guides folder through a link': [(c, root) => {
      fs.symlinkSync(path.join(root, 'guides-a'), path.join(root, 'link-to-a'));
      page(root, 'guides-a', 'people-b.txt');
      c.customers[1].directory.file = path.join(root, 'link-to-a', 'people-b.txt');
      return c;
    }, /directory file of cust-b .*guides folder of cust-a/],
  };
  const notRefused = Object.entries(cases).filter(([, [change, words]]) => {
    try { loadConfig(setup(change).file); return true; } catch (e) { return !(e instanceof ConfigError && words.test(e.message)); }
  }).map(([name]) => name);
  // the config file itself kept in a guides folder
  const { root, file } = setup();
  const inGuides = path.join(root, 'guides-b', 'aegis-slack.json');
  fs.copyFileSync(file, inGuides);
  try { loadConfig(inGuides); notRefused.push('the config file inside a guides folder'); } catch (e) { if (!(e instanceof ConfigError && /config file .*guides folder of cust-b/.test(e.message))) notRefused.push('the config file inside a guides folder'); }
  assert.deepEqual(notRefused, [], 'each of these loaded, or was refused for another reason');
  // still allowed: the directory files and the config file next to the guides folders
  assert.equal(loadConfig(file).customers.length, 2);
});

// Batch 16, task 24: a customer given as a company folder (src/company.js). Two company folders and a config naming them,
// beside a state folder; change edits the config and may change the folders.
const { companyFolder } = require('./fakes.js');
const rewrite = (dir, name, edit) => { const f = path.join(dir, name); const j = JSON.parse(fs.readFileSync(f, 'utf8')); edit(j); fs.writeFileSync(f, JSON.stringify(j)); };
function companies(change = (c) => c) {
  const root = tmp();
  fs.mkdirSync(path.join(root, 'state'));
  const folders = { a: companyFolder(root, 'A'), b: companyFolder(root, 'B') };
  const config = change({ stateDir: path.join(root, 'state'), customers: [{ company: folders.a }, { company: folders.b }] }, root, folders);
  const file = path.join(root, 'config.json');
  fs.writeFileSync(file, JSON.stringify(config));
  return { root, file, ...folders };
}

// Wrong implementation it catches: a company folder not read at all (its customer has no team id, so its messages find no
// customer), one shared fake MDM for every company, the setup or the lookup deps lost on the way through loadConfig, and
// a company that cannot stand beside a customer given field by field.
test('a customer may name a company folder in place of the separate fields; two companies load apart', () => {
  const { file, a, b } = companies();
  const config = loadConfig(file);
  const [ca, cb] = config.customers;
  assert.deepEqual([ca.id, ca.teamId, ca.helpChannels, ca.itChannel, ca.guidesDir, ca.directory], ['company-a', 'T0SIMA01', ['C0SIMAHELP'], 'C0SIMAIT', path.join(a, 'guides'), { kind: 'fake', file: path.join(a, 'directory.json') }]);
  assert.deepEqual([cb.id, cb.guidesDir, cb.company.devicesFile], ['company-b', path.join(b, 'guides'), path.join(b, 'devices.json')]);
  assert.equal(customerForTeam(config, 'T0SIMA01'), ca);
  assert.equal(customerForTeam(config, 'T0SIMB01'), cb);
  assert.notEqual(ca.company.lookupDeps.transport, cb.company.lookupDeps.transport, 'each company has its own fake MDM');
  assert.match(ca.company.setup, /company A/);
  assert.match(cb.company.setup, /company B/);
  const mixed = setup((c, root) => { c.customers.push({ company: companyFolder(root, 'C') }); return c; });
  assert.deepEqual(loadConfig(mixed.file).customers.map((c) => c.id), ['cust-a', 'cust-b', 'company-c']);
});

// Wrong implementation it catches: the cross-customer checks made before the company folders are read (they compare
// nothing for a company), a company folder whose fields are mixed with ones typed beside it, a refusal that does not say
// which customer, and a devices file reached through a link into another company's guides folder (a guide search there
// would quote B's devices into A's prompt).
test('a company customer keeps every check of the config', () => {
  const cases = {
    'one company folder named twice': [(c, root, { a }) => { c.customers[1].company = a; return c; }, /same customer id/],
    'a company folder with another field beside it': [(c) => { c.customers[0].teamId = 'T0OTHER1'; return c; }, /customers\[0\]: a customer with a company folder takes no other field \(teamId\)/],
    'a relative company folder': [(c) => { c.customers[0].company = 'company-a'; return c; }, /customers\[0\]: the company folder must be an absolute path/],
    'a broken company folder': [(c, root, { b }) => { fs.rmSync(path.join(b, 'devices.json')); return c; }, /customers\[1\]: devices\.json: cannot be read/],
    'two companies with one team id': [(c, root, { b }) => { rewrite(b, 'company.json', (j) => { j.teamId = 'T0SIMA01'; }); return c; }, /same team id/],
    'two companies with one help channel': [(c, root, { b }) => { rewrite(b, 'company.json', (j) => { j.helpChannel = 'C0SIMAHELP'; }); return c; }, /same help channel/],
    'a company IT channel that is the other company\'s help channel': [(c, root, { b }) => { rewrite(b, 'company.json', (j) => { j.itChannel = 'C0SIMAHELP'; }); return c; }, /IT channel of company-b is also a help channel/],
    'a company and a customer with one team id': [(c, root) => { c.customers.push({ id: 'cust-x', teamId: 'T0SIMB01', helpChannels: ['C0HELPX'], itChannel: 'C0ITX', guidesDir: fs.mkdirSync(path.join(root, 'guides-x')) || path.join(root, 'guides-x'), directory: { kind: 'fake', file: path.join(root, 'people-x.json') } }); return c; }, /same team id/],
    'a company folder inside the other company\'s guides folder': [(c, root, { a }) => { c.customers[1].company = companyFolder(path.join(a, 'guides'), 'C'); return c; }, /guides folder/],
    'a company\'s guides folder that is a link to the other company\'s': [(c, root, { a, b }) => { fs.rmSync(path.join(b, 'guides'), { recursive: true }); fs.symlinkSync(path.join(a, 'guides'), path.join(b, 'guides')); return c; }, /guides folders of company-a and company-b/],
    'a devices file reached through a link into the other company\'s guides folder': [(c, root, { a, b }) => {
      fs.renameSync(path.join(b, 'devices.json'), path.join(a, 'guides', 'devices-b.txt'));
      fs.symlinkSync(path.join(a, 'guides', 'devices-b.txt'), path.join(b, 'devices.json'));
      return c;
    }, /devices file of company-b .*guides folder of company-a/],
    'a state folder inside a company\'s guides folder': [(c, root, { a }) => { c.stateDir = path.join(a, 'guides', 'state'); return c; }, /state folder/],
  };
  const notRefused = Object.entries(cases).filter(([, [change, words]]) => {
    try { loadConfig(companies(change).file); return true; } catch (e) { return !(e instanceof ConfigError && words.test(e.message)); }
  }).map(([name]) => name);
  assert.deepEqual(notRefused, [], 'each of these loaded, or was refused for another reason');
});

// Batch 16, breaker r1 W2. Wrong implementation it catches: devices files never compared across companies (the code
// before this fix: only directory files were), or compared as typed, so company B's devices.json kept as a link to
// company A's loads and B's fake MDM serves A's device records into B's prompt, lookups and IT note.
test('breaker r1 W2: two companies with one devices file, reached through a link, are refused at load', () => {
  const { file } = companies((c, root, { a, b }) => {
    fs.rmSync(path.join(b, 'devices.json'));
    fs.symlinkSync(path.join(a, 'devices.json'), path.join(b, 'devices.json'));
    return c;
  });
  assert.throws(() => loadConfig(file), (e) => e instanceof ConfigError && /same devices file/.test(e.message));
});

// Batch 16, breaker r2 A2 and A3: a hard link is one file under two names, and every path compare keeps them apart (a real
// path follows a symbolic link, not a hard link), so company B's fake MDM served company A's device records (A2) and B's
// lookups read A's people (A3). Wrong implementation the A2 test catches: the device and inode compared for directory
// files and not for devices files.
test('breaker r2 A2: two companies whose devices files are one file through a hard link are refused at load', () => {
  const { file } = companies((c, root, { a, b }) => {
    fs.rmSync(path.join(b, 'devices.json'));
    fs.linkSync(path.join(a, 'devices.json'), path.join(b, 'devices.json'));
    return c;
  });
  assert.throws(() => loadConfig(file), (e) => e instanceof ConfigError && /same devices file/.test(e.message));
});

// Wrong implementations the A3 test catches: the device and inode compared for devices files and not for directory files
// (both refusals fail); a directory file that cannot be read for its device and inode (one not made yet) taken as a
// refusal, which would stop an honest config whose directory file comes later (the last two loads fail).
test('breaker r2 A3: two customers whose directory files are one file through a hard link are refused at load; directory files not made yet still load', () => {
  const companyLink = companies((c, root, { a, b }) => {
    fs.rmSync(path.join(b, 'directory.json'));
    fs.linkSync(path.join(a, 'directory.json'), path.join(b, 'directory.json'));
    return c;
  });
  assert.throws(() => loadConfig(companyLink.file), (e) => e instanceof ConfigError && /same directory file/.test(e.message), 'two company folders');
  const fieldLink = setup((c, root) => {
    fs.writeFileSync(path.join(root, 'people-cust-a.json'), '{}');
    fs.linkSync(path.join(root, 'people-cust-a.json'), path.join(root, 'people-cust-b.json'));
    return c;
  });
  assert.throws(() => loadConfig(fieldLink.file), (e) => e instanceof ConfigError && /same directory file/.test(e.message), 'two customers given field by field');
  // still allowed: directory files not made yet (no device and inode to compare), and two files that are not linked
  assert.equal(loadConfig(setup().file).customers.length, 2);
  assert.equal(loadConfig(setup((c, root) => { for (const id of ['cust-a', 'cust-b']) fs.writeFileSync(path.join(root, `people-${id}.json`), '{}'); return c; }).file).customers.length, 2);
});

// Batch 16, breaker r2 A5: the Mac opens a folder made as "cafe" with an accent in NFC under its NFD spelling too, and
// every check folded letter case alone, so two customers shared a guides folder and a directory file. Catches: Unicode
// form folded where directory files are compared and not where guides folders are (the guides case loads).
test('breaker r2 A5: one folder or file spelled in NFC and in NFD is one place to every check of the config', (t) => {
  const nfc = 'café';
  const nfd = 'café';
  const probe = tmp();
  fs.mkdirSync(path.join(probe, nfc));
  // on a volume that keeps the two spellings apart (Linux, Windows) they are two folders, and this case does not arise
  if (!fs.existsSync(path.join(probe, nfd))) { t.skip('this volume keeps the two spellings apart'); return; }
  const withGuides = (c, root) => { fs.mkdirSync(path.join(root, nfc)); c.customers[0].guidesDir = path.join(root, nfc); return c; };
  const cases = {
    'one guides folder spelled two ways': [(c, root) => { withGuides(c, root); c.customers[1].guidesDir = path.join(root, nfd); return c; }, /guides folders of cust-a and cust-b/],
    'one directory file, not made yet, spelled two ways': [(c, root) => { c.customers[0].directory.file = path.join(root, `${nfc}.json`); c.customers[1].directory.file = path.join(root, `${nfd}.json`); return c; }, /same directory file/],
    'a directory file inside a guides folder spelled the other way': [(c, root) => { withGuides(c, root); c.customers[1].directory.file = path.join(root, nfd, 'people.txt'); return c; }, /directory file of cust-b .*guides folder of cust-a/],
    'a state folder inside a guides folder spelled the other way': [(c, root) => { withGuides(c, root); c.stateDir = path.join(root, nfd, 'state'); return c; }, /state folder/],
  };
  const notRefused = Object.entries(cases).filter(([, [change, words]]) => {
    try { loadConfig(setup(change).file); return true; } catch (e) { return !(e instanceof ConfigError && words.test(e.message)); }
  }).map(([name]) => name);
  assert.deepEqual(notRefused, [], 'each of these loaded, or was refused for another reason');
  // a guides folder with an accent, spelled one way, beside the other customer's: allowed by A5, refused since breaker r3
  // W3, since its name opens under spellings no deny rule names (the W3 test below)
  refused(setup((c, root) => { fs.mkdirSync(path.join(root, nfd)); c.customers[0].guidesDir = path.join(root, nfd); return c; }).file, /guides folder of cust-a has letters with more than one Unicode spelling/);
});

// Batch 16, breaker r1 W3: every folder and file the config names goes into a session's deny rules as given and as
// resolved, and a path holding a character the CLI's matcher reads specially gets a rule for another path. Wrong
// implementation it catches: no check at load (the config loads and every turn fails at its session's start); the check
// made on the path as typed only, so a folder reached through a plain-named link loads; a check of the state folder alone,
// so a guides folder, a directory file, a company folder or the config file with such a name loads. Only characters
// Windows allows in a name are made here; the rule builder's own test covers * ? and the backslash.
test('breaker r1 W3: a folder or file the config names whose path holds a glob or rule character is refused at load, also through a link', () => {
  const cases = {
    'a state folder': [(c, root) => { c.stateDir = path.join(root, 'state [1]'); return c; }, /state folder \(stateDir\) has a path a deny rule cannot hold/],
    'a state folder through a plain-named link': [(c, root) => {
      fs.mkdirSync(path.join(root, 'state (old)'));
      fs.symlinkSync(path.join(root, 'state (old)'), path.join(root, 'state-link'));
      c.stateDir = path.join(root, 'state-link');
      return c;
    }, /state folder \(stateDir\) has a path a deny rule cannot hold/],
    'a guides folder': [(c, root) => { fs.mkdirSync(path.join(root, 'guides {a}')); c.customers[0].guidesDir = path.join(root, 'guides {a}'); return c; }, /guides folder of cust-a has a path a deny rule cannot hold/],
    'a directory file': [(c, root) => { c.customers[1].directory.file = path.join(root, 'people[b].json'); return c; }, /directory file of cust-b has a path a deny rule cannot hold/],
    'a company folder': [(c, root) => { fs.mkdirSync(path.join(root, 'acme [1]')); c.customers.push({ company: companyFolder(path.join(root, 'acme [1]'), 'C') }); return c; }, /company folder of company-c has a path a deny rule cannot hold/],
  };
  const notRefused = Object.entries(cases).filter(([, [change, words]]) => {
    try { loadConfig(setup(change).file); return true; } catch (e) { return !(e instanceof ConfigError && words.test(e.message)); }
  }).map(([name]) => name);
  // the config file itself kept in such a folder
  const { root, file } = setup();
  fs.mkdirSync(path.join(root, 'conf (1)'));
  const moved = path.join(root, 'conf (1)', 'config.json');
  fs.copyFileSync(file, moved);
  try { loadConfig(moved); notRefused.push('the config file'); } catch (e) { if (!(e instanceof ConfigError && /config file has a path a deny rule cannot hold/.test(e.message))) notRefused.push('the config file'); }
  assert.deepEqual(notRefused, [], 'each of these loaded, or was refused for another reason');
  // still allowed: a plain name with a space and signs
  assert.equal(loadConfig(setup((c, r) => { c.stateDir = path.join(r, 'state 2 a.b-c_d'); return c; }).file).customers.length, 2);
});

// Code review r1 F1. Wrong implementation it catches: devices settings never compared across customers, so customer B set
// up with customer A's envPrefix reads A's Jamf or Fleet credentials, or with A's host in other letter case reaches A's
// tenant; and an envPrefix whose shape is checked only at lookup time, so a config that can read no device loads silently.
test('two customers with one Jamf or Fleet envPrefix or host, or an envPrefix of the wrong shape, are refused at load', () => {
  const devices = (x) => ({ jamf: { host: `jamf.customer-${x}.example.invalid`, envPrefix: `CUSTOMER_${x.toUpperCase()}_` }, fleet: { host: `fleet.customer-${x}.example.invalid`, envPrefix: `CUSTOMER_${x.toUpperCase()}_` } });
  const both = (change) => (c, root) => { c.customers[0].devices = devices('a'); c.customers[1].devices = devices('b'); return change(c, root); };
  const cases = {
    'one Jamf envPrefix for two customers': [both((c) => { c.customers[1].devices.jamf.envPrefix = 'CUSTOMER_A_'; return c; }), /same jamf envPrefix/],
    'one Fleet envPrefix for two customers': [both((c) => { c.customers[1].devices.fleet.envPrefix = 'CUSTOMER_A_'; return c; }), /same fleet envPrefix/],
    'one Jamf host for two customers, letter case aside': [both((c) => { c.customers[1].devices.jamf.host = 'JAMF.Customer-A.example.invalid'; return c; }), /same jamf host/],
    'one Fleet host for two customers': [both((c) => { c.customers[1].devices.fleet.host = 'fleet.customer-a.example.invalid'; return c; }), /same fleet host/],
    'a Jamf envPrefix of the wrong shape': [both((c) => { c.customers[0].devices.jamf.envPrefix = 'customer_a'; return c; }), /devices\.jamf\.envPrefix/],
    'a Fleet envPrefix missing': [both((c) => { delete c.customers[1].devices.fleet.envPrefix; return c; }), /devices\.fleet\.envPrefix/],
  };
  const notRefused = Object.entries(cases).filter(([, [change, words]]) => {
    try { loadConfig(setup(change).file); return true; } catch (e) { return !(e instanceof ConfigError && words.test(e.message)); }
  }).map(([name]) => name);
  assert.deepEqual(notRefused, [], 'each of these loaded, or was refused for another reason');
  // still allowed: each customer with its own settings (one prefix for its own Jamf and Fleet), and a customer with none
  assert.equal(loadConfig(setup(both((c) => c)).file).customers[1].devices.fleet.envPrefix, 'CUSTOMER_B_');
  assert.equal(loadConfig(setup(both((c) => { c.customers[1].devices = { jamf: null, fleet: null }; return c; })).file).customers.length, 2);
});

// Batch 16, breaker r3 W1: macOS opens one folder under other spellings that no path compare joins, and realpath keeps
// them as given: /System/Volumes/Data<path> (the data volume behind its firmlinks) and /.nofollow<path>; /.vol/<dev>/<ino>
// has no real path at all. So customer B's guides folder given as another spelling of A's loaded, and B's guide search
// quoted A's page; the same for the state folder, the folder holding a directory file and the config file. Wrong
// implementation it catches: the device and inode compared for the guides folders themselves only, not for each folder on
// a path's way up, so a guides folder inside another, a state folder or a directory file inside a guides folder, or the
// config file in one, each by another spelling, loads. A second: the walk up made along the path as given only, so a
// directory file that is a link to a file in B's guides folder by its firmlink spelling loads.
test('breaker r3 W1: a folder or file given under another spelling of a guides folder or of the state folder is refused at load', (t) => {
  const DATA = '/System/Volumes/Data';
  if (!fs.existsSync(DATA + tmp())) { t.skip('no /System/Volumes/Data spelling on this system (not macOS)'); return; }
  const firm = (p) => DATA + p;
  const vol = (p) => { const s = fs.statSync(p); return `/.vol/${s.dev}/${s.ino}`; };
  const people = (root, dir) => { fs.mkdirSync(path.join(root, dir), { recursive: true }); fs.writeFileSync(path.join(root, dir, 'people.txt'), '{}'); return path.join(root, dir, 'people.txt'); };
  const cases = {
    'B\'s guides folder that is A\'s by its firmlink spelling': [(c) => { c.customers[1].guidesDir = firm(c.customers[0].guidesDir); return c; }, /guides folders of cust-a and cust-b/],
    'B\'s guides folder that is A\'s by its /.nofollow spelling': [(c) => { c.customers[1].guidesDir = `/.nofollow${c.customers[0].guidesDir}`; return c; }, /guides folders of cust-a and cust-b/],
    'B\'s guides folder inside A\'s, by its firmlink spelling': [(c, root) => { fs.mkdirSync(path.join(root, 'guides-a', 'inner')); c.customers[1].guidesDir = firm(path.join(root, 'guides-a', 'inner')); return c; }, /guides folders of cust-a and cust-b/],
    'B\'s guides folder that is the state folder by its firmlink spelling': [(c, root) => { c.customers[1].guidesDir = firm(path.join(root, 'state')); return c; }, /state folder \(stateDir\) and the guides folder of cust-b/],
    'a state folder inside A\'s guides folder by its firmlink spelling': [(c, root) => { c.stateDir = firm(path.join(root, 'guides-a', 'state')); return c; }, /state folder \(stateDir\) and the guides folder of cust-a/],
    'a state folder inside A\'s guides folder by its /.vol spelling': [(c, root) => { fs.mkdirSync(path.join(root, 'guides-a', 'inner')); c.stateDir = vol(path.join(root, 'guides-a', 'inner')); return c; }, /state folder \(stateDir\)/],
    'A\'s directory file in a folder that is B\'s guides folder by its firmlink spelling': [(c, root) => { c.customers[0].directory.file = people(root, 'p'); c.customers[1].guidesDir = firm(path.join(root, 'p')); return c; }, /directory file of cust-a .*guides folder of cust-b/],
    'A\'s directory file a link to a file in B\'s guides folder by its firmlink spelling': [(c, root) => {
      fs.symlinkSync(firm(people(root, 'guides-b')), path.join(root, 'people-link.json'));
      c.customers[0].directory.file = path.join(root, 'people-link.json');
      return c;
    }, /directory file of cust-a .*guides folder of cust-b/],
  };
  const notRefused = Object.entries(cases).filter(([, [change, words]]) => {
    try { loadConfig(setup(change).file); return true; } catch (e) { return !(e instanceof ConfigError && words.test(e.message)); }
  }).map(([name]) => name);
  // company B's guides folder a link to company A's by its firmlink spelling (the breaker's attempt 5)
  const linked = companies((c, root, { a, b }) => { fs.rmSync(path.join(b, 'guides'), { recursive: true }); fs.symlinkSync(firm(path.join(a, 'guides')), path.join(b, 'guides')); return c; });
  try { loadConfig(linked.file); notRefused.push('company B\'s guides a link to A\'s by firmlink'); } catch (e) { if (!(e instanceof ConfigError && /guides folders of company-a and company-b/.test(e.message))) notRefused.push('company B\'s guides a link to A\'s by firmlink'); }
  // the config file kept in B's guides folder, which the config names by its firmlink spelling (attempt 9)
  const { root, file } = setup((c, r) => { c.customers[1].guidesDir = firm(path.join(r, 'guides-b')); return c; });
  const inGuides = path.join(root, 'guides-b', 'config.txt');
  fs.copyFileSync(file, inGuides);
  try { loadConfig(inGuides); notRefused.push('the config file in B\'s guides by firmlink'); } catch (e) { if (!(e instanceof ConfigError && /config file is inside the guides folder of cust-b/.test(e.message))) notRefused.push('the config file in B\'s guides by firmlink'); }
  assert.deepEqual(notRefused, [], 'each of these loaded, or was refused for another reason');
  // still allowed: two customers beside each other; a guides folder reached through a plain link to its own folder; two
  // companies; the repository's own demo company with a state folder outside the repository
  assert.equal(loadConfig(setup().file).customers.length, 2);
  assert.equal(loadConfig(setup((c, r) => { fs.symlinkSync(path.join(r, 'guides-a'), path.join(r, 'guides-a-link')); c.customers[0].guidesDir = path.join(r, 'guides-a-link'); return c; }).file).customers.length, 2);
  assert.equal(loadConfig(companies().file).customers.length, 2);
  const own = tmp();
  fs.mkdirSync(path.join(own, 'state'));
  fs.writeFileSync(path.join(own, 'config.json'), JSON.stringify({ stateDir: path.join(own, 'state'), customers: [{ company: path.join(REPO_ROOT, 'config', 'demo-company') }] }));
  assert.equal(loadConfig(path.join(own, 'config.json')).customers.length, 1);
});

// Batch 16, breaker r3 W3: a name with two composed letters opens on the Mac under every mix of their NFC and NFD forms,
// and every folder and file the config names becomes a deny rule, which cannot name them all; so such a path is refused at
// load, by name, as given and as resolved, as breaker r1 W3 refuses a glob character. Wrong implementation it catches: the
// check made on the path as typed only, so a state folder reached through a plain-named link loads; and a check for a path
// not already in NFC only, so a name typed in NFC (most tools write that form) loads.
test('breaker r3 W3: a folder or file the config names whose letters have an NFC and an NFD spelling is refused at load, also through a link', () => {
  const nfc = (s) => s.normalize('NFC');
  const nfd = (s) => s.normalize('NFD');
  const cases = {
    'a state folder in NFC': [(c, root) => { c.stateDir = path.join(root, nfc('\u00e9tat')); return c; }, /state folder \(stateDir\) has letters with more than one Unicode spelling/],
    'a state folder through a plain-named link': [(c, root) => {
      fs.mkdirSync(path.join(root, nfc('\u00e9tat-old')));
      fs.symlinkSync(path.join(root, nfc('\u00e9tat-old')), path.join(root, 'state-link'));
      c.stateDir = path.join(root, 'state-link');
      return c;
    }, /state folder \(stateDir\) has letters with more than one Unicode spelling/],
    'a guides folder in NFD': [(c, root) => { fs.mkdirSync(path.join(root, nfd('guides-\u00e9'))); c.customers[0].guidesDir = path.join(root, nfd('guides-\u00e9')); return c; }, /guides folder of cust-a has letters with more than one Unicode spelling/],
    'a directory file in NFC': [(c, root) => { c.customers[1].directory.file = path.join(root, nfc('people-\u00fc.json')); return c; }, /directory file of cust-b has letters with more than one Unicode spelling/],
    'a company folder in NFC': [(c, root) => { fs.mkdirSync(path.join(root, nfc('soci\u00e9t\u00e9'))); c.customers.push({ company: companyFolder(path.join(root, nfc('soci\u00e9t\u00e9')), 'C') }); return c; }, /company folder of company-c has letters with more than one Unicode spelling/],
  };
  const notRefused = Object.entries(cases).filter(([, [change, words]]) => {
    try { loadConfig(setup(change).file); return true; } catch (e) { return !(e instanceof ConfigError && words.test(e.message)); }
  }).map(([name]) => name);
  // the config file itself kept in such a folder
  const { root, file } = setup();
  fs.mkdirSync(path.join(root, nfc('r\u00e9glages')));
  const moved = path.join(root, nfc('r\u00e9glages'), 'config.json');
  fs.copyFileSync(file, moved);
  try { loadConfig(moved); notRefused.push('the config file'); } catch (e) { if (!(e instanceof ConfigError && /config file has letters with more than one Unicode spelling/.test(e.message))) notRefused.push('the config file'); }
  assert.deepEqual(notRefused, [], 'each of these loaded, or was refused for another reason');
  // still allowed: plain names, and names whose letters have one spelling only (no composed form)
  assert.equal(loadConfig(setup().file).customers.length, 2);
  assert.equal(loadConfig(setup((c, r) => { fs.mkdirSync(path.join(r, 'Stra\u00dfe')); c.customers[0].guidesDir = path.join(r, 'Stra\u00dfe'); c.stateDir = path.join(r, '\u6587\u6863'); return c; }).file).customers.length, 2);
});

// Batch 16, breaker r4 F2(i): a canonical singleton (the Ohm, Kelvin or Angstrom sign, U+037E, U+0387, U+1FEF, a CJK
// compatibility ideograph) has one NFC and NFD form, both unlike it, so r3's check passed it: a guides folder of two Ohm
// signs loaded (the breaker's p2 case 2.10), and the Mac opens it under a mix of Ohm signs and Omegas no rule names. Wrong
// implementations it catches: r3's check (NFC compared with NFD), under which every case loads; the check made on the path
// as given only, under which a state folder reached through a plain-named link loads.
test('breaker r4 F2(i): a folder or file the config names holding a canonical singleton is refused at load, naming it, also through a link; Greek Omega and plain K still load', () => {
  const cases = {
    'a guides folder of two Ohm signs': [(c, root) => { fs.mkdirSync(path.join(root, '\u2126\u2126')); c.customers[0].guidesDir = path.join(root, '\u2126\u2126'); return c; }, /guides folder of cust-a has letters with more than one Unicode spelling.*\u2126\u2126/],
    'a state folder through a plain-named link': [(c, root) => {
      fs.mkdirSync(path.join(root, 'st\u037Ete'));
      fs.symlinkSync(path.join(root, 'st\u037Ete'), path.join(root, 'state-link'));
      c.stateDir = path.join(root, 'state-link');
      return c;
    }, /state folder \(stateDir\) has letters with more than one Unicode spelling.*state-link/],
    'a directory file with the Kelvin sign': [(c, root) => { c.customers[1].directory.file = path.join(root, '\u212Ailo.json'); return c; }, /directory file of cust-b has letters with more than one Unicode spelling.*\u212Ailo/],
    'a company folder with a CJK compatibility ideograph': [(c, root) => { fs.mkdirSync(path.join(root, 'x\uF900')); c.customers.push({ company: companyFolder(path.join(root, 'x\uF900'), 'C') }); return c; }, /company folder of company-c has letters with more than one Unicode spelling/],
  };
  const notRefused = Object.entries(cases).filter(([, [change, words]]) => {
    try { loadConfig(setup(change).file); return true; } catch (e) { return !(e instanceof ConfigError && words.test(e.message)); }
  }).map(([name]) => name);
  assert.deepEqual(notRefused, [], 'each of these loaded, or was refused for another reason');
  // still allowed: a Greek Omega, and the plain characters a singleton folds to (F2(ii) is the owner's decision)
  assert.equal(loadConfig(setup((c, r) => { fs.mkdirSync(path.join(r, '\u03A9\u03A9')); c.customers[0].guidesDir = path.join(r, '\u03A9\u03A9'); c.stateDir = path.join(r, 'st;te'); fs.mkdirSync(c.stateDir); c.customers[1].directory.file = path.join(r, 'Kilo.json'); return c; }).file).customers.length, 2);
});

// Batch 16, breaker r3 W4: the guide search resolves the guides folder at each search, so customer B's guides folder
// replaced after load (by a link to customer A's, by A's folder moved into its place, or with its company folder swapped
// for a link to A's) made B's next search quote A's page. The identity (device and inode) loadConfig records is checked at
// each search. Wrong implementations it catches: the identity recorded at B's first search rather than at load (the swap
// is made before B's first search, so A's identity is recorded and A's page quoted); and the real path recorded at load
// in place of the identity (A's folder moved into B's place has B's real path, and loads A's page).
test('breaker r3 W4: a guides folder replaced after load is refused at the guide search, naming the customer; its own pages added after load are found', () => {
  const { guidesFor } = require('./guides.js');
  const loaded = (swap) => {
    const { root, file } = setup();
    fs.writeFileSync(path.join(root, 'guides-a', 'vpn.md'), 'invented page of cust-a: vpn steps');
    fs.writeFileSync(path.join(root, 'guides-b', 'printer.md'), 'invented page of cust-b: printer steps');
    const config = loadConfig(file);
    swap(root);
    return config.customers;
  };
  const cases = {
    'B\'s guides folder swapped for a link to A\'s': (root) => {
      fs.renameSync(path.join(root, 'guides-b'), path.join(root, 'guides-b-old'));
      fs.symlinkSync(path.join(root, 'guides-a'), path.join(root, 'guides-b'));
    },
    'A\'s guides folder moved into B\'s place': (root) => {
      fs.renameSync(path.join(root, 'guides-b'), path.join(root, 'guides-b-old'));
      fs.renameSync(path.join(root, 'guides-a'), path.join(root, 'guides-b'));
    },
  };
  const quoted = [];
  for (const [name, swap] of Object.entries(cases)) {
    const [, b] = loaded(swap);
    try { const found = guidesFor(b).find(['vpn']); if (found.length) quoted.push(`${name}: ${found[0].excerpt}`); else quoted.push(`${name}: not refused`); } catch (e) { if (!/the guides folder of cust-b is not the folder loaded with the config/.test(e.message)) quoted.push(`${name}: ${e.message}`); }
  }
  // company B's folder swapped for a link to company A's after load
  const { file, a, b } = companies();
  const company = loadConfig(file).customers[1];
  fs.renameSync(b, `${b}-old`);
  fs.symlinkSync(a, b);
  try { const found = guidesFor(company).find(['printers']); quoted.push(`company B's folder a link to A's: ${found.length ? found[0].excerpt : 'not refused'}`); } catch (e) { if (!/the guides folder of company-b is not the folder loaded with the config/.test(e.message)) quoted.push(`company B's folder a link to A's: ${e.message}`); }
  assert.deepEqual(quoted, [], 'B\'s search quoted another customer\'s page, or was not refused for this reason');
  // still allowed: a page added to a customer's own folder after load; the other customer's search after B's swap; a
  // guides folder reached through a plain link at load
  const [ca, cb] = loaded((root) => fs.writeFileSync(path.join(root, 'guides-b', 'vpn.md'), 'invented page of cust-b: vpn on the b network'));
  assert.deepEqual(guidesFor(cb).find(['vpn']).map((g) => g.excerpt), ['> invented page of cust-b: vpn on the b network']);
  assert.deepEqual(guidesFor(ca).find(['vpn']).map((g) => g.path), ['vpn.md']);
  const [aAfter, swapped] = loaded(cases['B\'s guides folder swapped for a link to A\'s']);
  assert.throws(() => guidesFor(swapped).find(['vpn']), /not the folder loaded/);
  assert.deepEqual(guidesFor(aAfter).find(['vpn']).map((g) => g.path), ['vpn.md']);
  const linked = setup((c, r) => { fs.symlinkSync(path.join(r, 'guides-a'), path.join(r, 'guides-a-link')); c.customers[0].guidesDir = path.join(r, 'guides-a-link'); return c; });
  fs.writeFileSync(path.join(linked.root, 'guides-a', 'vpn.md'), 'invented page of cust-a: vpn steps');
  assert.deepEqual(guidesFor(loadConfig(linked.file).customers[0]).find(['vpn']).map((g) => g.path), ['vpn.md']);
});

// Batch 16, breaker r4 F3 (lookups): the directory file is read again by its path at each lookup, so after load B's
// directory.json made a link or a hard link to A's, A's file moved into its place, or B's company folder made a link to
// A's gave B's lookups A's person and serials. Each lookup now refuses a file that is a link, has a second name, or is
// not the one loadConfig recorded, naming the customer and no path. Wrong implementations it catches: the identity
// recorded at the first lookup rather than at load (each swap is made before it); the link and second-name checks with
// no identity (A's file moved into B's place, and B's company folder made a link to A's, pass both); the real path
// recorded in place of the identity (A's file moved into B's place has B's path).
test('breaker r4 F3: a directory file replaced after load is refused at each lookup, naming the customer; each company\'s own and an edit in place are read', async () => {
  const { runLookups } = require('./lookups.js');
  const people = (d) => path.join(d, 'directory.json');
  const cases = {
    'B\'s directory file made a link to A\'s': ({ a, b }) => { fs.rmSync(people(b)); fs.symlinkSync(people(a), people(b)); },
    'B\'s directory file made a hard link to A\'s': ({ a, b }) => { fs.rmSync(people(b)); fs.linkSync(people(a), people(b)); },
    'A\'s directory file moved into B\'s place': ({ a, b }) => { fs.renameSync(people(a), people(b)); },
    'B\'s company folder made a link to A\'s': ({ a, b }) => { fs.renameSync(b, `${b}-old`); fs.symlinkSync(a, b); },
  };
  const leaked = [];
  for (const [name, swap] of Object.entries(cases)) {
    const fx = companies();
    const b = loadConfig(fx.file).customers[1];
    swap(fx);
    try {
      const got = await runLookups({ customer: b, slackUserId: 'U0SIMA01' }, b.company.lookupDeps);
      leaked.push(`${name}: not refused (${JSON.stringify(got.identity)})`);
    } catch (e) {
      if (!/^the directory file of company-b .*; restart the app to check it again$/.test(e.message) || e.message.includes(fx.root)) leaked.push(`${name}: ${e.message}`);
    }
  }
  assert.deepEqual(leaked, [], 'B\'s lookup read another company\'s people, or was not refused for this reason');
  // still read: each company's own people beside the other's, and B's own file edited in place after load
  const fx = companies();
  const [ca, cb] = loadConfig(fx.file).customers;
  assert.equal((await runLookups({ customer: ca, slackUserId: 'U0SIMA01' }, ca.company.lookupDeps)).identity.account, 'asha@[@Aegion_DOMAIN]');
  assert.equal((await runLookups({ customer: cb, slackUserId: 'U0SIMB01' }, cb.company.lookupDeps)).identity.account, 'ashb@[@Aegion_DOMAIN]');
  assert.equal((await runLookups({ customer: cb, slackUserId: 'U0SIMA01' }, cb.company.lookupDeps)).identity, null);
  fs.writeFileSync(people(fx.b), JSON.stringify({ U0SIMB03: { account: 'cedarb@[@Aegion_DOMAIN]', display: 'Cedar', deviceSerials: [] } }));
  assert.equal((await runLookups({ customer: cb, slackUserId: 'U0SIMB03' }, cb.company.lookupDeps)).identity.display, 'Cedar');
});

// Batch 16, breaker r4 F3 (guides): W4 checks only the guides folder's own identity, so after load A's guides folder, or
// A's directory file renamed people.txt, moved into B's guides folder was quoted into B's prompt. The guide search now
// skips a page that is any customer's directory or devices file or the config file, and refuses a folder walked that is
// another customer's guides or company folder or the state folder, naming the customer. Wrong implementations it
// catches: W4 alone (every case found); the files skipped by name, not identity (people.txt, devices.md and config.txt
// are found); only another customer's guides folder refused (the company folder and the state folder moved in pass).
test('breaker r4 F3: a guide search skips a page that is a directory, devices or config file and refuses a folder that is another customer\'s or the state folder, moved in after load; pages and folders added to its own are found', () => {
  const { guidesFor } = require('./guides.js');
  const words = ['printers', 'asha', 'ashb', 'placeholder', 'statedir'];
  const into = (fx, ...p) => path.join(fx.b, 'guides', ...p);
  const refusedAs = {
    'A\'s guides folder moved in': [(fx) => fs.renameSync(path.join(fx.a, 'guides'), into(fx, 'moved-in')), /another customer's guides folder/],
    'A\'s company folder moved in': [(fx) => fs.renameSync(fx.a, into(fx, 'company-moved')), /another customer's company folder/],
    'the state folder moved in': [(fx) => { fs.writeFileSync(path.join(fx.root, 'state', 'note.md'), 'invented state page: statedir'); fs.renameSync(path.join(fx.root, 'state'), into(fx, 'state-moved')); }, /the state folder/],
  };
  const skipped = {
    'A\'s directory file moved in as a page': (fx) => fs.renameSync(path.join(fx.a, 'directory.json'), into(fx, 'people.txt')),
    'A\'s devices file moved in as a page': (fx) => fs.renameSync(path.join(fx.a, 'devices.json'), into(fx, 'devices.md')),
    'the config file moved in as a page': (fx) => fs.renameSync(fx.file, into(fx, 'config.txt')),
    'B\'s own directory file moved in as a page': (fx) => fs.renameSync(path.join(fx.b, 'directory.json'), into(fx, 'own.txt')),
  };
  const wrong = [];
  for (const [name, [swap, what]] of Object.entries(refusedAs)) {
    const fx = companies();
    const b = loadConfig(fx.file).customers[1];
    swap(fx);
    try { wrong.push(`${name}: not refused (${guidesFor(b).find(words, { max: 10 }).map((g) => g.path).join(', ')})`); } catch (e) {
      if (!(/^the guides folder of company-b holds /.test(e.message) && what.test(e.message)) || e.message.includes(fx.root)) wrong.push(`${name}: ${e.message}`);
    }
  }
  for (const [name, swap] of Object.entries(skipped)) {
    const fx = companies();
    const b = loadConfig(fx.file).customers[1];
    swap(fx);
    const paths = guidesFor(b).find(words, { max: 10 }).map((g) => g.path);
    if (paths.join() !== 'printers.md') wrong.push(`${name}: ${paths.join(', ')}`);
  }
  assert.deepEqual(wrong, [], 'B\'s search quoted these, or a folder was not refused for this reason');
  // still found: a page and a folder of pages added to B's own guides after load, beside A's own search
  const fx = companies();
  const [ca, cb] = loadConfig(fx.file).customers;
  fs.writeFileSync(into(fx, 'vpn.md'), 'invented page of company B: vpn');
  fs.mkdirSync(into(fx, 'howto'));
  fs.writeFileSync(into(fx, 'howto', 'wifi.md'), 'invented page of company B: wifi');
  assert.deepEqual(guidesFor(cb).find(['vpn', 'wifi', 'printers'], { max: 10 }).map((g) => g.path).sort(), ['howto/wifi.md', 'printers.md', 'vpn.md']);
  assert.deepEqual(guidesFor(ca).find(['printers']).map((g) => g.path), ['printers.md']);
});

// Batch 16, breaker r4 F3 (the turn): a refusal reaches the review card as a problem, as W4's does, and none of the
// other company's people or pages reach the prompt or the draft; a turn before the change has no such problem. Wrong
// implementations it catches: the lookups refusal logged as a failed read (no problem, so the draft could be posted);
// the moved-in folder skipped without a word (no problem).
test('breaker r4 F3: through the app, a replaced directory file and a folder moved into the guides are problems on the draft, and no other company\'s data reaches it', async (t) => {
  const { startSimulated } = require('./simulated.js');
  const { companyFolder: company, fakeRunClaude } = require('./fakes.js');
  const root = tmp();
  fs.mkdirSync(path.join(root, 'state'));
  const [a, b] = [company(root, 'A'), company(root, 'B')];
  const runClaude = fakeRunClaude();
  const sim = startSimulated({ companyDirs: [a, b], stateDir: path.join(root, 'state'), deps: { session: { runClaude, lookupClaimProblems: () => [] } } });
  const honest = await sim.send({ companyId: 'company-b', user: 'U0SIMB01', text: 'My printers will not print.' });
  assert.deepEqual(honest.draft.problems.filter((p) => /lookups failed|guide search failed/.test(p)), []);
  assert.equal(honest.lookups[0].found, true);
  fs.rmSync(path.join(b, 'directory.json'));
  fs.symlinkSync(path.join(a, 'directory.json'), path.join(b, 'directory.json'));
  fs.renameSync(path.join(a, 'guides'), path.join(b, 'guides', 'moved-in'));
  const turn = await sim.send({ companyId: 'company-b', user: 'U0SIMA01', text: 'My printers will not print.' });
  const problems = turn.draft.problems.join('\n');
  assert.match(problems, /^the lookups failed \(the directory file of company-b is a link; restart the app to check it again\)$/m);
  assert.match(problems, /^the guide search failed \(the guides folder of company-b holds another customer's guides folder, moved in after load; restart the app to check it again\)$/m);
  const seen = JSON.stringify(turn.draft) + runClaude.calls[1].prompt;
  for (const other of ['asha@', 'SIMA0001', 'company A']) assert.ok(!seen.includes(other), `${other} reached the draft or the prompt`);
});

// Batch 16, breaker r5 (F3's named form, the breaker's probe p4 case 4.1): after load, company A's company.json renamed
// into B's guides as setup.md was quoted into B's prompt (A's setup text, team id and channels), as A's directory file was
// before r4's F3 fix: guidesSkip held the directory, devices and config files only. The company file's identity is now
// recorded at load and skipped too. Wrong implementations it catches: the file skipped by the name company.json (a renamed
// file passes); the identity recorded at the first search rather than at load (the file is moved before it, so none is).
test('breaker r5: a company.json moved into a customer\'s guides under any name is skipped by its identity at load; the company\'s own pages still read', () => {
  const { guidesFor } = require('./guides.js');
  const words = ['printers', 't0sima01', 'c0simahelp', 't0simb01', 'c0simbhelp'];
  const into = (fx, ...p) => path.join(fx.b, 'guides', ...p);
  const moves = {
    'A\'s company.json renamed setup.md': (fx) => fs.renameSync(path.join(fx.a, 'company.json'), into(fx, 'setup.md')),
    'A\'s company.json renamed company.txt in a folder made after load': (fx) => { fs.mkdirSync(into(fx, 'notes')); fs.renameSync(path.join(fx.a, 'company.json'), into(fx, 'notes', 'company.txt')); },
    'B\'s own company.json renamed own-setup.md': (fx) => fs.renameSync(path.join(fx.b, 'company.json'), into(fx, 'own-setup.md')),
  };
  const quoted = [];
  for (const [name, move] of Object.entries(moves)) {
    const fx = companies();
    const b = loadConfig(fx.file).customers[1];
    move(fx);
    const paths = guidesFor(b).find(words, { max: 10 }).map((g) => g.path);
    if (paths.join() !== 'printers.md') quoted.push(`${name}: ${paths.join(', ')}`);
  }
  assert.deepEqual(quoted, [], 'B\'s search quoted a company file');
  // still found: B's own page, a page added to B's guides after load, and A's own page in A's search
  const fx = companies();
  const [ca, cb] = loadConfig(fx.file).customers;
  fs.writeFileSync(into(fx, 'slack.md'), 'invented page of company B: the help channel C0SIMBHELP');
  assert.deepEqual(guidesFor(cb).find(words, { max: 10 }).map((g) => g.path).sort(), ['printers.md', 'slack.md']);
  assert.deepEqual(guidesFor(ca).find(['printers']).map((g) => g.path), ['printers.md']);
});

// Batch 16, fix round 1 (breaker W10; loaded since batch 15). Every session of every customer is denied each guides folder,
// each company folder and the state folder whole, so one that is, holds or sits in a folder sessions read left them blind
// there, and nothing said so. Wrong implementations it catches: the folder compared as given only (a link to knowledge/
// loads); "inside" refused and "holds" not (docs/, or the folder the repository sits in); the guides folder checked and the
// other two not; every folder of the repository refused, so the demo companies no longer load.
test('breaker fr1 W10: a folder every session is denied that is, holds or is inside a folder every session reads is refused at load; the demo companies still load', (t) => {
  const repo = (...p) => path.join(REPO_ROOT, ...p);
  const guides = (dir) => (c) => { c.customers[0].guidesDir = dir; return c; };
  const cases = {
    'guides that are knowledge/': [guides(repo('knowledge')), /guides folder of cust-a .*knowledge/],
    'guides inside knowledge/': [guides(repo('knowledge', 'networking')), /guides folder of cust-a .*knowledge/],
    'guides that are the runbooks': [guides(repo('.claude', 'commands')), /guides folder of cust-a .*\.claude\/commands/],
    'guides that hold docs/aegis/': [guides(repo('docs')), /guides folder of cust-a .*docs\/aegis/],
    'guides inside modules/': [guides(repo('modules', 'security')), /guides folder of cust-a .*modules/],
    'guides that are the repository': [guides(repo()), /guides folder of cust-a .*knowledge/],
    'guides that hold the repository': [guides(path.dirname(REPO_ROOT)), /guides folder of cust-a .*knowledge/],
    'guides a link to knowledge/': [(c, root) => { fs.symlinkSync(repo('knowledge'), path.join(root, 'link-k')); return guides(path.join(root, 'link-k'))(c); }, /guides folder of cust-a .*knowledge/],
    'a state folder that holds the repository': [(c) => { c.stateDir = path.dirname(REPO_ROOT); return c; }, /state folder \(stateDir\) .*knowledge/],
  };
  const loads = (file, words) => { try { loadConfig(file); return true; } catch (e) { return !(e instanceof ConfigError && words.test(e.message)); } };
  const notRefused = Object.entries(cases).filter(([, [change, words]]) => loads(setup(change).file, words)).map(([name]) => name);
  // a company folder that holds the repository: none can be made here, so company.js is made to say so
  const company = require('./company.js');
  const { loadCompany } = company;
  t.after(() => { company.loadCompany = loadCompany; });
  const own = tmp();
  fs.mkdirSync(path.join(own, 'state'));
  const demo = { stateDir: path.join(own, 'state'), customers: ['config/demo-company', 'scripts/eval/thread/companies/google-stack'].map((d) => ({ company: repo(d) })) };
  const file = path.join(own, 'config.json');
  fs.writeFileSync(file, JSON.stringify(demo));
  company.loadCompany = (dir) => { const r = loadCompany(dir); r.customer.company.dir = path.dirname(REPO_ROOT); return r; };
  if (loads(file, /company folder of \S+ .*knowledge/)) notRefused.push('a company folder that holds the repository');
  company.loadCompany = loadCompany;
  assert.deepEqual(notRefused, [], 'each of these loaded, or was refused for another reason');
  assert.equal(loadConfig(file).customers.length, 2, 'the demo companies\' own folders');
});

// Wrong implementations it catches: a missing directory taken as "guides only", so a config with a typing mistake loads
// and looks nothing up without a word; guidesOnly: true with a directory beside it loading, with one of the two dropped.
test('guidesOnly: a customer with no directory and no devices loads beside an ordinary one, and only when it says so', () => {
  const only = (more = {}) => (c) => { const { directory, devices, ...rest } = c.customers[0]; c.customers[0] = { ...rest, guidesOnly: true, ...more }; return c; };
  const { file } = setup(only());
  const [a, b] = loadConfig(file).customers;
  assert.deepEqual([a.guidesOnly, a.directory, a.devices], [true, null, { jamf: null, fleet: null }]);
  assert.deepEqual([b.directory.kind, 'guidesOnly' in b], ['fake', false], 'the ordinary customer keeps its shape');

  const fake = { kind: 'fake', file: '/people.json' };
  refused(setup(only({ directory: fake })).file, /guidesOnly is true.*also has directory; take it out/);
  refused(setup(only({ devices: { jamf: null, fleet: null } })).file, /also has devices; take it out/);
  refused(setup(only({ directory: fake, devices: {} })).file, /also has directory and devices; take them out/);
  refused(setup(only({ guidesOnly: 'true' })).file, /guidesOnly must be true or false/);
  refused(setup(only({ guidesOnly: false })).file, /directory must be/);
  refused(setup(only({ guidesOnly: undefined })).file, /directory must be/);
});

// Wrong implementation it catches: a guides-only customer left out of the tenant checks with its directory, so two of them
// can share a team id, a guides folder or the state folder.
test('guidesOnly: the tenant checks still hold for it', () => {
  const only = (change) => setup((c) => { c.customers = c.customers.map(({ directory, devices, ...rest }) => ({ ...rest, guidesOnly: true })); return change(c); }).file;
  assert.equal(loadConfig(only((c) => c)).customers.length, 2);
  refused(only((c) => { c.customers[1].teamId = 'T0AAAA1'; return c; }), /team id/);
  refused(only((c) => { c.customers[1].guidesDir = c.customers[0].guidesDir; return c; }), /guides folders/);
  refused(only((c) => { c.stateDir = c.customers[0].guidesDir; return c; }), /state folder/);
});
