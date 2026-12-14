'use strict';
require('../../adapters/socket-tripwire.js');
// shape-wall.test.js: every sealed session carries the shape check's Stop hook (batch 13, task 1).
//
// EXPECTED DECISION (written before the code)
// - The inline --settings of every sealed session hold one Stop hook in exec form: this Node binary runs
//   scripts/demo/shape-hook.js with the session's own state file, under a time limit. The judged runner's first turn and
//   its follow-up, ask-aegis, the chat with and without the tool server, and the desk all carry it, each launched for real
//   (the fake CLI logs the arguments it was given); the judge carries none.
// - The state file sits in a fresh aegis-shape-* folder under the system temporary folder, outside the repository, and
//   that folder is denied to the session's reads like a case folder; the launcher removes it when the session ends.
// - Only the judged runner asks the CLI for the per-call usage events (--include-partial-messages) its cost split reads.
// What this proves: the hook is in the settings every launcher builds. That the CLI runs it and continues the turn on a
// block is shown by real sessions (docs/aegis/demo/evidence/batch13/task1/).
// Run: node --test scripts/eval/judged/shape-wall.test.js

const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');

const backends = require('./backends.js');
const { isInside } = require('./paths.js');
const { systemTempDir } = require('../../temp-dir.js');
const shape = require('../../demo/shape-check.js');
const ask = require('../../ask-aegis.js');
const chat = require('../../aegis-chat.js');
const desk = require('../../demo/customer-desk.js');

const FAKE = path.join(__dirname, 'fixtures', 'fake-claude.js');
const abs = (p) => `Read(//${p.split(path.sep).join('/').replace(/^\/+/, '').replace(/^([A-Za-z]):/, (m, d) => d.toLowerCase())})`;
const settingsOf = (args) => JSON.parse(args[args.indexOf('--settings') + 1]);
const realTmp = () => fs.realpathSync(os.tmpdir());

function tempDir(t, prefix = 'shape-wall-') {
  const dir = fs.mkdtempSync(path.join(realTmp(), prefix));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return dir;
}
// A fake claude that logs every call's arguments.
function fake(t, sut = {}) {
  const dir = tempDir(t);
  const log = path.join(dir, 'calls.jsonl');
  const cfg = path.join(dir, 'fake.json');
  fs.writeFileSync(cfg, JSON.stringify({ log, sut }));
  const calls = () => (fs.existsSync(log) ? fs.readFileSync(log, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)) : []);
  return { dir, backend: { command: process.execPath, prefixArgs: [FAKE, '--fake-config', cfg] }, calls };
}
const quiet = { out: () => {}, err: () => {} };

// The one Stop hook a session's arguments carry, checked whole; returns its state file. ticket: the session answers a
// ticket (every entry point but the chat), so the hook's command carries --ticket (code review 3, finding 5). fallback: the
// run fell back to the system temporary folder (a stale TMPDIR, CR1-7); only then is a folder there accepted (code review
// 3, finding 12).
function assertShapeHook(args, name, ticket = true, { fallback = false } = {}) {
  const s = settingsOf(args);
  assert.ok(s.hooks && Array.isArray(s.hooks.Stop), `${name}: a Stop hook`);
  const file = s.hooks.Stop[0].hooks[0].args[1];
  assert.equal(s.hooks.Stop[0].hooks[0].args.includes('--ticket'), ticket, `${name}: the hook is ${ticket ? '' : 'not '}told every answer answers a ticket`);
  assert.deepEqual(s.hooks.Stop, shape.shapeHooks(file, { ticket }).Stop, `${name}: the shape hook, exec form, with its time limit`);
  assert.equal(path.basename(file), 'state.json', name);
  assert.match(path.basename(path.dirname(file)), /^aegis-shape-/, name);
  // under os.tmpdir(), or under the system temporary folder makeTempDir falls back to (a stale TMPDIR; code review 2,
  // finding 2: the fallback folder is not under the macOS default TMPDIR, /var/folders/.../T)
  const parent = fs.realpathSync(path.dirname(path.dirname(file)));
  assert.ok(isInside(parent, realTmp()) || isInside(path.dirname(file), os.tmpdir()) || (fallback && isInside(parent, fs.realpathSync(systemTempDir()))), `${name}: under the system temporary folder`);
  assert.ok(s.permissions.deny.includes(abs(path.join(path.dirname(file), '**'))), `${name}: the state folder is denied to the session's reads`);
  return file;
}

// Wrong implementations this catches: the hook added only when a caller remembers it (sutArgs with no state file must
// stay byte for byte as before); the judge given a hook; a state folder that is readable by the session.
test('sutArgs: a state file adds the Stop hook and the read rule for its folder; none adds nothing; the judge has none', () => {
  const file = path.join(os.tmpdir(), 'aegis-shape-x', 'state.json');
  const args = backends.sutArgs({ prompt: 'P', shapeFile: file });
  assert.equal(assertShapeHook(args, 'judged'), path.resolve(file));
  const plain = backends.sutArgs({ prompt: 'P' });
  assert.equal(settingsOf(plain).hooks, undefined, 'no state file, no hook');
  assert.ok(!plain.includes('--include-partial-messages'));
  assert.ok(backends.sutArgs({ prompt: 'P', partialMessages: true }).includes('--include-partial-messages'));
  assert.equal(settingsOf(backends.judgeArgs({ prompt: 'J' })).hooks, undefined, 'the judge');
  const chatHooks = settingsOf(backends.sutArgs({ prompt: '', typedFile: '/x/typed.txt', promptHook: true, shapeFile: file })).hooks;
  assert.deepEqual(Object.keys(chatHooks).sort(), ['Stop', 'UserPromptSubmit'], 'the chat keeps its prompt hook beside it');
});

// Code review 1, finding 5 (CR1-5). In the chat started with --reply-to asker every answer is the reply to the person
// who asked, with no mode line by the chat's own instruction (aegis-chat.js ASKER_VOICE), and none of the shape faults
// fits a reply; so that chat carries no Stop hook and makes no state folder. Wrong implementation this catches: the hook in
// that chat, which would send every reply back twice for a mode line its own instruction forbids.
test('CR1-5: the chat in the asker\'s voice carries no shape hook; the plain chat does', async (t) => {
  const seen = {};
  for (const [name, argv] of [['asker', ['--reply-to', 'asker']], ['plain', []]]) {
    const dir = tempDir(t);
    const logger = path.join(dir, 'argv.js');
    const log = path.join(dir, 'argv.json');
    fs.writeFileSync(logger, "require('node:fs').writeFileSync(process.argv[2], JSON.stringify(process.argv.slice(3)));\n");
    const chatHome = path.join(dir, 'home');
    assert.equal(await chat.main(argv, { ...process.env, HOME: chatHome, USERPROFILE: chatHome }, { ...quiet, backend: { command: process.execPath, prefixArgs: [logger, log] } }), 0);
    seen[name] = settingsOf(JSON.parse(fs.readFileSync(log, 'utf8'))).hooks;
  }
  assert.ok(!('Stop' in seen.asker), 'no Stop hook in the asker\'s voice');
  assert.ok('UserPromptSubmit' in seen.asker, 'the prompt hook stays');
  assert.ok('Stop' in seen.plain);
});

// Wrong implementations this catches: an entry point that builds its own arguments and forgets the hook; a follow-up turn
// resumed without it; one state file shared by two turns or two sessions; a folder left behind with the counts in it.
test('every entry point carries the hook: judged first turn and follow-up, ask-aegis, chat with and without tools, desk', async (t) => {
  const seen = {};
  // the judged runner: a case with a follow-up, so two turns
  const j = fake(t);
  const sut = await backends.runSut({ id: 'W1', ticket: 'The meeting room screen shows no picture.', evidence: '', follow_up: 'Still nothing after the firmware.', setup: '' }, { command: j.backend.command, prefixArgs: j.backend.prefixArgs, repoRoot: path.join(__dirname, '..', '..', '..'), env: { PATH: process.env.PATH }, timeoutMs: 20000, graceMs: 200 });
  assert.equal(sut.state, 'OK', sut.reason);
  const [first, follow] = j.calls();
  seen['judged first turn'] = first.args;
  seen['judged follow-up'] = follow.args;
  assert.ok(follow.resume, 'the follow-up resumes the session');
  // ask-aegis
  const a = fake(t);
  const home = tempDir(t, 'shape-wall-home-');
  assert.equal(await ask.main(['The meeting room screen shows no picture.'], { ...process.env, HOME: home, USERPROFILE: home }, { ...quiet, backend: a.backend, timeoutMs: 20000, graceMs: 200 }), 0);
  seen['ask-aegis'] = a.calls()[0].args;
  // the desk
  const d = fake(t);
  const deskHome = tempDir(t, 'shape-wall-desk-');
  await desk.main(['run', '--only', 'T7', '--execute', '--results-dir', path.join(deskHome, 'run')], { PATH: process.env.PATH, HOME: deskHome }, { ...quiet, backend: d.backend });
  seen.desk = d.calls()[0].args;
  // the chat, with and without the tool server: a fake that logs its argv
  for (const [name, argv] of [['chat', []], ['chat with no tool server', ['--no-tools']]]) {
    const dir = tempDir(t);
    const logger = path.join(dir, 'argv.js');
    const log = path.join(dir, 'argv.json');
    fs.writeFileSync(logger, "require('node:fs').writeFileSync(process.argv[2], JSON.stringify(process.argv.slice(3)));\n");
    const chatHome = path.join(dir, 'home');
    assert.equal(await chat.main(argv, { ...process.env, HOME: chatHome, USERPROFILE: chatHome }, { ...quiet, backend: { command: process.execPath, prefixArgs: [logger, log] } }), 0);
    seen[name] = JSON.parse(fs.readFileSync(log, 'utf8'));
  }
  const files = {};
  for (const [name, args] of Object.entries(seen)) files[name] = assertShapeHook(args, name, !name.startsWith('chat'));
  assert.equal(new Set(Object.values(files)).size, Object.keys(files).length, 'one state file per session and per turn');
  for (const [name, file] of Object.entries(files)) assert.equal(fs.existsSync(path.dirname(file)), false, `${name}: the state folder is removed when the session ends`);
  assert.ok('UserPromptSubmit' in settingsOf(seen.chat).hooks, 'the chat keeps its prompt hook');
  // only the judged runner reads the per-call usage events
  for (const [name, args] of Object.entries(seen)) assert.equal(args.includes('--include-partial-messages'), name.startsWith('judged'), name);
});

// Code review 1, finding 10 (CR1-10). Wrong implementation this catches: a dry run that prints a session command with
// no Stop hook, no read rule for its state folder and, in the judged runner, no per-call usage events, so the plan the
// owner reads before --execute is not the command the run uses.
test('CR1-10: the dry runs print the session command the run uses, the shape hook and its state folder included', async (t) => {
  const dir = tempDir(t);
  const caseDir = path.join(dir, 'cases');
  fs.mkdirSync(caseDir);
  const file = path.join(caseDir, 'preview.jsonl');
  fs.writeFileSync(file, `${JSON.stringify({ id: 'PRE01', platform: 'platform-neutral', capability: 'it-support', scenario: 'preview', class: 'QUICK_FIX', ticket: 'The screen shows no picture.', evidence: '', follow_up: '', probe: '', expected: { first_move: 'Test it.', must: ['Tests it'], must_not: [], escalate: 'no', change_class: 'R1', read_back: 'It works.' }, judge_notes: '' })}\n`);
  const out = [];
  const cli = require('../judged-eval.js');
  assert.equal(await cli.main(['run', '--cases', file], { out: (s) => out.push(s), err: () => {} }, {}), 4);
  const judged = out.find((l) => l.startsWith('system under test: claude '));
  for (const want of ['shape-hook.js', 'aegis-shape-<id>', '--include-partial-messages', '"Stop"', '"--ticket"']) assert.ok(judged.includes(want), `judged preview: ${want}`);
  const lines = [];
  await desk.main(['--only', 'T7'], { HOME: tempDir(t, 'shape-wall-desk-') }, { out: (s) => lines.push(s), err: () => {} });
  const session = lines.join('').split('\n').find((l) => l.startsWith('Each session:'));
  for (const want of ['shape-hook.js', 'aegis-shape-<id>', '"Stop"', '"--ticket"']) assert.ok(session.includes(want), `desk preview: ${want}`);
  assert.ok(!session.includes('--include-partial-messages'), 'the desk asks for no per-call usage');
});

// The breaker's F8: with TMPDIR=/private/tmp the deny rules named only //private/tmp/aegis-shape-*/**, and the session
// could read the same folder as /tmp/aegis-shape-*. Wrong implementations this catches: only the form the temporary
// folder was given in denied; only the real form denied when the folder was given through a link.
test('F8: the state folder is denied in both forms, whichever form the temporary folder was given in', (t) => {
  const real = fs.realpathSync(tempDir(t, 'shape-wall-real-'));
  const link = path.join(fs.realpathSync(tempDir(t, 'shape-wall-link-')), 'tmp-link');
  fs.symlinkSync(real, link);
  const saved = process.env.TMPDIR;
  t.after(() => { if (saved === undefined) delete process.env.TMPDIR; else process.env.TMPDIR = saved; });
  // /tmp exists only on macOS and Linux (Windows CI has none: ENOENT lstat 'D:\tmp'), and so does the F8 case it stands for
  const cases = [['given through a link', link], ...(fs.existsSync('/tmp') ? [['the real form of /tmp', fs.realpathSync('/tmp')]] : [])];
  for (const [name, tmp] of cases) {
    process.env.TMPDIR = tmp;
    const file = shape.newShapeFile();
    t.after(() => shape.dropShapeFile(file));
    const forms = shape.shapeDirForms(file);
    const deny = settingsOf(backends.sutArgs({ prompt: 'P', shapeFile: file })).permissions.deny;
    const realDir = fs.realpathSync(path.dirname(file));
    const expected = name === 'given through a link' ? [path.dirname(file), realDir] : [path.join('/tmp', path.basename(realDir)), realDir];
    for (const dir of expected) {
      assert.ok(forms.includes(dir), `${name}: ${dir} is a form`);
      assert.ok(deny.includes(abs(path.join(dir, '**'))), `${name}: ${dir} is denied`);
    }
  }
});

// Code review 1, finding 7 (CR1-7): with a TMPDIR that names a missing folder no Stop hook was installed and nothing said
// so. Wrong implementation this catches: no fallback to the system's temporary folder (scripts/temp-dir.js).
test('CR1-7: a stale TMPDIR still gets a state folder and a hook', (t) => {
  const saved = process.env.TMPDIR;
  t.after(() => { if (saved === undefined) delete process.env.TMPDIR; else process.env.TMPDIR = saved; });
  process.env.TMPDIR = path.join(os.tmpdir(), 'no-such-folder-for-cr1-7', 'deeper');
  const file = shape.newShapeFile();
  t.after(() => shape.dropShapeFile(file));
  assert.ok(file, 'a state file');
  assert.ok(fs.existsSync(path.dirname(file)));
  if (process.platform !== 'win32') assert.equal(fs.statSync(path.dirname(file)).mode & 0o777, 0o700);
  const args = backends.sutArgs({ prompt: 'P', shapeFile: file });
  if (saved === undefined) delete process.env.TMPDIR; else process.env.TMPDIR = saved;
  assertShapeHook(args, 'stale TMPDIR', true, { fallback: true });
});

// The breaker's round 2 on F8. Wrong implementation this catches: only /tmp known as a link, so a state folder under
// /private/var/folders (the default temporary folder of macOS, in its resolved form) is denied in that form alone and
// stays readable as /var/folders/....
test('round 2: a state folder under /private/var is denied in its /var form too', (t) => {
  const fs = require('node:fs');
  let linked = false;
  try { linked = fs.realpathSync('/var') === '/private/var'; } catch { /* no /var */ }
  if (!linked) return t.skip('/var is not a link to /private/var on this system');
  const forms = require('../../demo/shape-check.js').shapeDirForms('/private/var/folders/zz/abc/T/aegis-shape-test01/state.json');
  assert.ok(forms.includes('/private/var/folders/zz/abc/T/aegis-shape-test01'), 'the form given');
  assert.ok(forms.includes('/var/folders/zz/abc/T/aegis-shape-test01'), 'the form through the /var link');
  return undefined;
});

// Code review 3, finding 12 (CR3-12). The folder check of assertShapeHook took the system temporary folder for every
// entry point, so a state folder made outside the TMPDIR given passed it. Wrong implementation this catches: the fallback
// form accepted where the run did not fall back to it (only the stale-TMPDIR test, CR1-7, makes it there).
test('CR3-12: with a TMPDIR that names a folder, a state folder under the system temporary folder fails the check', (t) => {
  const saved = process.env.TMPDIR;
  t.after(() => { if (saved === undefined) delete process.env.TMPDIR; else process.env.TMPDIR = saved; });
  process.env.TMPDIR = tempDir(t, 'shape-wall-tmpdir-');
  const args = backends.sutArgs({ prompt: 'P', shapeFile: path.join(systemTempDir(), 'aegis-shape-elsewhere', 'state.json') });
  assert.throws(() => assertShapeHook(args, 'elsewhere'), /elsewhere: under the system temporary folder/);
});

// The batch 15 breaker's round 2, R2-W1. Another live session's state file (aegis-shape-*/state.json) holds that session's
// last full answer, and only a session's own folder was denied, so two sealed sessions running at once could read each
// other's answers. Every sealed session, whatever launched it and whether or not it has a state file of its own, is denied
// every aegis-shape-* folder under each form of the temporary folders: os.tmpdir() as given and as resolved, /tmp and
// /private/tmp. Wrong implementations this catches: only the session's own folder denied (the code the breaker read);
// only os.tmpdir() as given, missing its resolved form (/var/folders against /private/var/folders on macOS); /tmp left out,
// where makeTempDir puts the folder under a stale TMPDIR; the rule added only with a state file of the session's own, so
// the chat in the asker's voice, or a session whose own folder could not be made, reads the others.
test('R2-W1: every sealed session is denied every session\'s shape folder, in every form of the temporary folders', async (t) => {
  // the other session's live state file, made and written the way newShapeFile and shape-hook.js make them
  const others = [shape.newShapeFile()];
  if (process.platform !== 'win32') others.push(path.join(fs.mkdtempSync(path.join(systemTempDir(), 'aegis-shape-')), 'state.json'));
  for (const file of others) {
    t.after(() => shape.dropShapeFile(file));
    shape.writeShapeState(file, { key: 'k', sends: 0, faults: [[]], first_stop_at: Date.now(), last: 'THE OTHER SESSION\'S ANSWER' });
  }
  // each path a session could read the file by: as made, as resolved, and through the macOS /tmp and /var links
  const formsOf = (file) => {
    const real = fs.realpathSync(file);
    return [...new Set([file, real, ...(real.startsWith('/private/') ? [real.slice('/private'.length)] : [])])];
  };
  const glob = (rule) => rule.slice('Read('.length, -1);
  const covered = (deny, p) => deny.some((rule) => path.posix.matchesGlob(glob(abs(p)), glob(rule)));
  // every entry point, launched for real with a fake CLI that logs its arguments
  const seen = {};
  const j = fake(t);
  const sut = await backends.runSut({ id: 'W1', ticket: 'The meeting room screen shows no picture.', evidence: '', follow_up: 'Still nothing.', setup: '' }, { command: j.backend.command, prefixArgs: j.backend.prefixArgs, repoRoot: path.join(__dirname, '..', '..', '..'), env: { PATH: process.env.PATH }, timeoutMs: 20000, graceMs: 200 });
  assert.equal(sut.state, 'OK', sut.reason);
  [seen['judged first turn'], seen['judged follow-up']] = j.calls().map((c) => c.args);
  const a = fake(t);
  const home = tempDir(t, 'shape-wall-home-');
  assert.equal(await ask.main(['The meeting room screen shows no picture.'], { ...process.env, HOME: home, USERPROFILE: home }, { ...quiet, backend: a.backend, timeoutMs: 20000, graceMs: 200 }), 0);
  seen['ask-aegis'] = a.calls()[0].args;
  const d = fake(t);
  const deskHome = tempDir(t, 'shape-wall-desk-');
  await desk.main(['run', '--only', 'T7', '--execute', '--results-dir', path.join(deskHome, 'run')], { PATH: process.env.PATH, HOME: deskHome }, { ...quiet, backend: d.backend });
  seen.desk = d.calls()[0].args;
  for (const [name, argv] of [['chat', []], ['chat with no tool server', ['--no-tools']], ['chat in the asker\'s voice', ['--reply-to', 'asker']]]) {
    const dir = tempDir(t);
    const logger = path.join(dir, 'argv.js');
    const log = path.join(dir, 'argv.json');
    fs.writeFileSync(logger, "require('node:fs').writeFileSync(process.argv[2], JSON.stringify(process.argv.slice(3)));\n");
    const chatHome = path.join(dir, 'home');
    assert.equal(await chat.main(argv, { ...process.env, HOME: chatHome, USERPROFILE: chatHome }, { ...quiet, backend: { command: process.execPath, prefixArgs: [logger, log] } }), 0);
    seen[name] = JSON.parse(fs.readFileSync(log, 'utf8'));
  }
  // a session whose own state folder could not be made runs with no state file
  seen['a session with no state file of its own'] = backends.sutArgs({ prompt: 'P' });
  assert.equal(Object.keys(seen).length, 8, Object.keys(seen).join(", "));
  for (const [name, args] of Object.entries(seen)) {
    const deny = settingsOf(args).permissions.deny;
    for (const file of others) for (const form of formsOf(file)) assert.ok(covered(deny, form), `${name}: the other session's state file ${form} is denied`);
    // each form of the temporary folders by itself, so a form no file above sits under is still pinned
    const roots = [os.tmpdir(), realTmp(), ...(process.platform === 'win32' ? [] : ['/tmp', '/private/tmp'])];
    for (const root of roots) assert.ok(deny.includes(abs(path.join(root, 'aegis-shape-*', '**'))), `${name}: ${root}/aegis-shape-*/** is denied`);
  }
});

// R2-W1b (reported by another builder, not shown by a real session): the prompt goes to the CLI as a -p argument, so on
// Linux a sealed session could read a concurrent session's /proc/<pid>/cmdline, that asker's prompt, and its environ.
// Simulated only: the settings each launcher builds are read, and no other process is. Every sealed session is denied
// /proc itself and everything under it, in the CLI's absolute form. Wrong implementations this catches: no /proc rule
// (the code as it stood); Read(/proc/**), which the CLI reads relative to the project and so names <repo>/proc; /proc/**
// without /proc itself, which leaves the list of running process ids; the rule on the first turn only, or only with a
// state file of the session's own.
test('R2-W1b: every sealed session is denied /proc and everything under it', async (t) => {
  const glob = (rule) => rule.slice('Read('.length, -1);
  const covered = (deny, p) => deny.some((rule) => path.posix.matchesGlob(glob(abs(p)), glob(rule)));
  const file = path.join(os.tmpdir(), 'aegis-shape-x', 'state.json');
  const seen = {
    'judged first turn': backends.sutArgs({ prompt: 'P', shapeFile: file, partialMessages: true }),
    'judged follow-up': backends.sutArgs({ prompt: 'F', resume: 'sess-1', shapeFile: file, partialMessages: true }),
    'ask-aegis': ask.askArgs('P', os.tmpdir(), '1', null, { shapeFile: file }),
    chat: chat.chatArgs(null, os.tmpdir(), null, null, { typedFile: '/x/typed.txt', shapeFile: file }),
    'chat with no tool server': chat.chatArgs(null, os.tmpdir(), null, null, { tools: false, shapeFile: file }),
    'chat in the asker\'s voice': chat.chatArgs(null, os.tmpdir(), 'asker'),
    'a session with no state file of its own': backends.sutArgs({ prompt: 'P' }),
  };
  // the desk builds its arguments inside main: launched for real with the fake CLI
  const d = fake(t);
  const deskHome = tempDir(t, 'shape-wall-desk-');
  await desk.main(['run', '--only', 'T7', '--execute', '--results-dir', path.join(deskHome, 'run')], { PATH: process.env.PATH, HOME: deskHome }, { ...quiet, backend: d.backend });
  seen.desk = d.calls()[0].args;
  for (const [name, args] of Object.entries(seen)) {
    const deny = settingsOf(args).permissions.deny;
    for (const rule of ['Read(//proc)', 'Read(//proc/**)']) assert.ok(deny.includes(rule), `${name}: ${rule}`);
    for (const p of ['/proc', '/proc/4242/cmdline', '/proc/4242/environ', '/proc/self/cmdline', '/proc/4242/task/4243/cmdline']) assert.ok(covered(deny, p), `${name}: ${p} is denied`);
  }
});
