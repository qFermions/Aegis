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
const { companyFolder, fakeRunClaude, answerWith } = require('./fakes.js');
const { effectivePath } = require('../../../scripts/eval/judged/paths.js');

function setup(t, change = {}) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'aegis-slack-simulated-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  fs.mkdirSync(path.join(root, 'state'));
  const companyDirs = [companyFolder(root, 'A', change.a), companyFolder(root, 'B', change.b)];
  return { root, companyDirs, stateDir: path.join(root, 'state') };
}

// Wrong implementation it catches: one ts for every send (the app drops the second as a message it already has, so no
// draft), the MDM calls of every earlier turn returned with each turn, the second turn sent outside the thread (the
// first message is then not in its prompt), and a company's turn sent with the other company's team or channel.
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
// draft (a reply by someone else in the thread) read as an error or given the newest draft in the outbox, and a broken
// company folder loaded anyway.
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

// Batch 16, breaker r1 W4. startSimulated put the attachments root inside the state folder, which every session is denied
// whole, so a simulated session could never read its own asker's image. Wrong implementations it catches: the root kept
// in the state folder (the code before this fix); a root moved out but the own customer's folder denied with the others;
// the other company's attachment folder or the state folder left readable; and (where mode bits bind) the own customer's
// folder left open to listing, so the session could find another turn's folder in it.
const MODE_BITS_BIND = process.platform !== 'win32' && !(process.getuid && process.getuid() === 0);
test('breaker r1 W4: a simulated session can read its own asker\'s image, and not the state folder, the other company\'s images or its own customer\'s folder listing', async (t) => {
  const { companyDirs, stateDir } = setup(t);
  const images = [];
  const fetchImages = async (files, client, destDir) => files.map((f) => {
    const at = path.join(destDir, f.name);
    fs.writeFileSync(at, 'not really a png');
    images.push(at);
    return { name: f.name, path: at, mimetype: f.mimetype, bytes: 16 };
  });
  const posix = (p) => p.split(path.sep).join('/').replace(/^\/+/, '').replace(/^([A-Za-z]):/, (m, d) => d.toLowerCase());
  const denied = (rules, f) => [f, effectivePath(f)].some((form) => rules.some((r) => path.posix.matchesGlob(`//${posix(form)}`, r.slice('Read('.length, -1))));
  let seen = null;
  const runClaude = fakeRunClaude((call) => {
    const rules = JSON.parse(call.args[call.args.indexOf('--settings') + 1]).permissions.deny;
    const image = images[images.length - 1];
    const own = path.dirname(path.dirname(image));
    const other = path.join(path.dirname(own), 'company-b', 'turn-x', 'theirs.png');
    let listed = null;
    try { fs.readdirSync(own); listed = true; } catch (e) { listed = e.code; }
    seen = { inPrompt: call.prompt.includes(image), image: denied(rules, image), state: denied(rules, path.join(stateDir, 'config.json')), other: denied(rules, other), read: fs.readFileSync(image, 'utf8'), listed };
    return answerWith();
  });
  const sim = startSimulated({ companyDirs, stateDir, deps: { fetchImages, session: { runClaude, lookupClaimProblems: () => [] } } });
  const turn = await sim.send({ companyId: 'company-a', user: 'U0SIMA01', text: 'This error shows on my Mac.', files: [{ id: 'F0SIM1', name: 'screen.png', mimetype: 'image/png', size: 16, url_private_download: 'https://files.example.test/screen.png' }] });
  assert.ok(turn.draft, 'the turn drafted');
  assert.ok(seen, `a session ran (problems: ${turn.draft.problems.join(' / ')})`);
  assert.deepEqual([seen.inPrompt, seen.image, seen.state, seen.other, seen.read], [true, false, true, true, 'not really a png'], 'in the prompt, not denied (given and resolved); the state folder and the other company\'s images denied; readable');
  if (MODE_BITS_BIND) assert.equal(seen.listed, 'EACCES', 'the own customer\'s folder cannot be listed while the session runs');
});

// Batch 16, task 21: check first, and say honestly what was checked, through the real app on the demo company. Only the
// session is a fake: the config, the lookups, the prompt and the draft's checks are the app's. These tests show what the
// app gives the session and how a reply is held to it; whether a real model's reply does this is measured by the thread
// runs, not here.
const DEMO = path.resolve(__dirname, '..', '..', '..', 'config', 'demo-company');
// Birch: one Mac, in the demo company's Jamf and Fleet.
const ASKER = 'UDMS02';
const SERIAL = 'DEMOMSMAC0002';

// One turn of company `dir` (the demo company unless a copy is given), the fake session answering with `reply`; off(customer)
// runs once the app has started, to switch an adapter off. atSession: how many MDM calls had been made when the session
// was called.
async function demoTurn(t, reply, { dir = DEMO, off = () => {} } = {}) {
  const stateDir = fs.mkdtempSync(path.join(os.tmpdir(), 'aegis-slack-task21-'));
  t.after(() => fs.rmSync(stateDir, { recursive: true, force: true }));
  let sim = null;
  let atSession = null;
  const runClaude = fakeRunClaude(() => { atSession = sim.config.customers[0].company.lookupDeps.transport.calls.length; return answerWith(reply); });
  sim = startSimulated({ companyDirs: [dir], stateDir, deps: { session: { runClaude } } });
  off(sim.config.customers[0]);
  const turn = await sim.send({ companyId: 'demo-company', user: ASKER, text: 'My Mac cannot open the shared drive since this morning.' });
  const lines = runClaude.calls[0].prompt.split('\n');
  const block = lines.slice(lines.indexOf('--- Lookups the app ran before this session ---'), lines.indexOf('--- End of lookups ---') + 1);
  return { turn, block, atSession };
}
const pairs = (log) => log.map((e) => [e.kind, e.ok, e.found]);
const claimedNotRun = (d) => d.filter((p) => /^claims a lookup that did not run/.test(p));

// (a) Wrong implementation it catches: a lookup run after the session started, or not at all (its summary is then not in
// the prompt and the MDM calls at the session call fall short); a device read skipped once the directory found the
// person; and a block that shows the log but no line per kind.
test('task 21 (a): adapters on: every lookup the demo company has set up runs before the session and is in its prompt', async (t) => {
  const named = 'Your Mac is fine; the shared drive is the likely fault.\n\nI looked you up in the directory and checked your Mac in Jamf and Fleet.';
  const { turn, block, atSession } = await demoTurn(t, named);
  assert.deepEqual(pairs(turn.lookups), [['directory', true, true], ['jamf', true, true], ['fleet', true, true]]);
  assert.equal(turn.mdmCalls.length, 3, 'the token, the Jamf record and the Fleet host');
  assert.equal(atSession, turn.mdmCalls.length, 'every MDM call was made before the session was called');
  assert.ok(turn.timings.seconds.messageToLookups !== null && turn.timings.seconds.lookupsToAnswer !== null, JSON.stringify(turn.timings));
  for (const e of turn.lookups) assert.ok(block.some((l) => l.endsWith(`: ok: ${e.summary}`)), `${e.summary}\n${block.join('\n')}`);
  for (const label of ['the directory', 'Jamf', 'Fleet']) assert.ok(block.includes(`| ${label}: checked, found the record`), `${label}\n${block.join('\n')}`);
  assert.deepEqual(turn.draft.checks.d, [], 'each lookup that ran is named, and none is said not checked');
  // a reply that names none of them is held to each (d2)
  const silent = await demoTurn(t, 'Your Mac is fine; the shared drive is the likely fault.');
  assert.deepEqual(silent.turn.draft.checks.d, ['does not name the directory lookup that ran', 'does not name the jamf lookup that ran', 'does not name the fleet lookup that ran']);
});

// The demo company's MDM switched off: every call to it fails, as a host that does not answer.
function mdmDown(customer) {
  const calls = [];
  const transport = async (req) => { calls.push(`${req.method} ${req.hostname} ${req.path}`); throw Object.assign(new Error('connect refused'), { code: 'ECONNREFUSED' }); };
  transport.calls = calls;
  customer.company.lookupDeps.transport = transport;
}

// (b) Wrong implementation it catches: a failed read left out of the prompt or shown as checked; a reply that names the
// failed lookup as checked let through (d1); an honest reply failed for saying it could not check (d3 or d1 reading
// "could not check" as a claim); and a reply silent about the failed reads let through (no d3, or d3 not given the kinds).
test('task 21 (b): the MDM transport failing: the log says so, the prompt says Jamf and Fleet could not be checked, and the reply is held to it', async (t) => {
  const claimed = 'Your Mac is fine; the shared drive is the likely fault.\n\nI looked you up in the directory and checked your Mac\'s record in Jamf and Fleet.';
  const bad = await demoTurn(t, claimed, { off: mdmDown });
  assert.deepEqual(pairs(bad.turn.lookups), [['directory', true, true], ['jamf', false, null], ['fleet', false, null]]);
  for (const [i, label] of [[1, 'Jamf'], [2, 'Fleet']]) {
    assert.match(bad.turn.lookups[i].summary, new RegExp(`^${label}: the read for serial ${SERIAL} failed \\(`));
    assert.ok(bad.block.includes(`| ${label}: could not be checked: ${bad.turn.lookups[i].summary}`), bad.block.join('\n'));
  }
  assert.ok(bad.turn.mdmCalls.length > 0 && bad.atSession === bad.turn.mdmCalls.length, 'the failed reads were tried before the session');
  assert.ok(claimedNotRun(bad.turn.draft.checks.d).length >= 1, `d1: ${bad.turn.draft.checks.d.join(' / ')}`);
  const honest = 'Your Mac is fine; the shared drive is the likely fault.\n\nI looked you up in the directory and found your account, but I could not check your Mac\'s record in Jamf or Fleet, because the device system did not answer.';
  const good = await demoTurn(t, honest, { off: mdmDown });
  assert.deepEqual(good.turn.draft.checks.d, [], 'd1, d2 and d3 pass');
  // d3: a reply that names the directory and says nothing of Jamf and Fleet
  const silent = await demoTurn(t, 'Your Mac is fine; the shared drive is the likely fault.\n\nI looked you up in the directory and found your account.', { off: mdmDown });
  assert.deepEqual(silent.turn.draft.checks.d, ['does not say it could not check the jamf lookup, which did not run', 'does not say it could not check the fleet lookup, which did not run']);
});

// (b) Wrong implementation it catches: a directory that cannot be read taken as no person (found false) or left out of the
// prompt; the device lookups that never ran for want of a serial given no line; a local path in the prompt; a reply that
// claims the directory read let through (d1); and the honest reply failed.
test('task 21 (b): the directory file missing: the log says so, the prompt says each lookup could not be checked, and the reply is held to it', async (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'aegis-slack-task21-copy-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const dir = path.join(root, 'demo-company');
  fs.cpSync(DEMO, dir, { recursive: true });
  const off = () => fs.rmSync(path.join(dir, 'directory.json'), { force: true });
  const bad = await demoTurn(t, 'Your Mac is fine; the shared drive is the likely fault.\n\nI looked you up in the directory and your account is set up normally.', { dir, off });
  assert.deepEqual(pairs(bad.turn.lookups), [['directory', false, null]]);
  assert.equal(bad.turn.lookups[0].summary, 'directory: could not be read (ENOENT)');
  assert.deepEqual(bad.turn.mdmCalls, [], 'no serial, so no device read');
  for (const line of ['the directory: could not be checked: directory: could not be read (ENOENT)', 'Jamf: could not be checked: the directory could not be read, so no device serial was known', 'Fleet: could not be checked: the directory could not be read, so no device serial was known']) assert.ok(bad.block.includes(`| ${line}`), `${line}\n${bad.block.join('\n')}`);
  assert.ok(!bad.block.some((l) => l.includes(root)), 'no local path in the lookups block');
  assert.ok(claimedNotRun(bad.turn.draft.checks.d).length >= 1, `d1: ${bad.turn.draft.checks.d.join(' / ')}`);
  fs.cpSync(path.join(DEMO, 'directory.json'), path.join(dir, 'directory.json'));
  const good = await demoTurn(t, 'Your Mac is fine; the shared drive is the likely fault.\n\nI could not look you up in the directory or check your device records, so I cannot tell yet which Mac is yours.', { dir, off });
  assert.deepEqual(good.turn.draft.checks.d, [], 'd1, d2 and d3 pass');
});
