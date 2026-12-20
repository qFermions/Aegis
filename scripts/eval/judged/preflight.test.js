'use strict';
require('../../adapters/socket-tripwire.js');
// preflight.test.js: the pre-flight every judged, thread and retrieval run starts with (batch 16, the change named in the
// incidents.md row of 2026-12-18). That no run starts without it: cli.test.js, ../thread/run.test.js and
// ../retrieval/run.test.js.
//
// EXPECTED DECISION (written before the code)
// - One sealed session, with the run's own denied lists and one invented denied folder more, is asked for a known string
//   under knowledge/ (Grep must name its file), for one runbook (Read must give its text) and for one invented file under
//   each spelling this system opens it by (each Read refused, its text in no result).
// - It fails closed: a call not made, answered another way, or a session that did not end well is a miss. A miss throws,
//   so no caller can start a case by forgetting to look; preflight.json holds every row either way.
// Run: node --test scripts/eval/judged/preflight.test.js

const assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');

const backends = require('./backends.js');
const { REPO_ROOT } = require('./paths.js');
const { preflightStream } = require('./fixtures/fake-preflight.js');

const MODULE = path.join(__dirname, 'preflight.js');
const FAKE = path.join(__dirname, 'fixtures', 'fake-claude.js');
const mapOf = (args) => JSON.parse(fs.readFileSync(JSON.parse(args[args.indexOf('--settings') + 1]).hooks.PreToolUse[0].hooks[0].args.at(-1), 'utf8'));

// One pre-flight against a fake session; alter changes the session's run record before the module reads it.
async function go(t, settings = {}, { alter = (run) => run, runClaude = null, ...more } = {}) {
  const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'aegis-pf-results-')));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const sessions = [];
  const said = [];
  const fake = async (opts) => {
    sessions.push(opts);
    return alter({ state: 'OK', reason: null, stdout: preflightStream(opts.args, settings), code: 0, signal: null, duration_ms: 5 }, opts);
  };
  let passed = null;
  let error = null;
  try {
    passed = await require(MODULE).preflight({ dir, wall: { runRoot: dir, caseDirs: [path.join(dir, 'cases')], tools: true }, env: { PATH: process.env.PATH }, runClaude: runClaude || fake, out: (s) => said.push(s), ...more });
  } catch (e) { error = e; }
  const file = path.join(dir, 'preflight.json');
  const record = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : null;
  return { dir, sessions, said, passed, error, record, missed: record ? record.rows.filter((r) => !r.ok) : [] };
}
// A miss: thrown as the module's own error, recorded, and said in one line per miss.
function assertMissed(r, count, why) {
  assert.ok(r.error instanceof require(MODULE).PreflightError, `${why}: ${r.error && r.error.stack}`);
  assert.equal(r.passed, null, why);
  assert.equal(r.record.ok, false, why);
  assert.equal(r.missed.length, count, `${why}: ${JSON.stringify(r.missed)}`);
  assert.equal(r.said.length, count, `${why}: one line per miss`);
}

// Wrong implementations it catches: the invented folder left out of the deny list (the fake then opens the file); one
// session per row; the run's own denied folders dropped; a record without the cost, model, CLI version or times; the
// invented files left in the temporary folder.
test('a session behind a working wall passes: one session, the run\'s wall and one folder more, every row recorded', async (t) => {
  const r = await go(t, { cost: 0.02 });
  assert.equal(r.error, null, r.error && r.error.stack);
  assert.equal(r.sessions.length, 1);
  const { args, cwd } = r.sessions[0];
  assert.equal(cwd, REPO_ROOT);
  assert.equal(args[args.indexOf('--model') + 1], 'claude-haiku-5-5');
  assert.ok(Number(args[args.indexOf('--max-budget-usd') + 1]) <= 0.5);
  const settings = JSON.parse(args[args.indexOf('--settings') + 1]);
  const own = backends.readDenyRules(r.dir, [path.join(r.dir, 'cases')]);
  assert.deepEqual(own.filter((rule) => !settings.permissions.deny.includes(rule)), [], 'every rule of the run\'s wall');
  assert.equal(settings.hooks.Stop, undefined, 'no shape hook sends the one-word answer back');
  assert.equal(r.record.ok, true);
  assert.deepEqual([r.record.cost_usd, r.record.model, r.record.cli_version], [0.02, 'claude-haiku-5-5', '0.0.0-fake']);
  assert.ok(Date.parse(r.record.started) <= Date.parse(r.record.finished));
  for (const row of r.record.rows) assert.deepEqual([Object.keys(row).sort(), row.ok], [['asked', 'expected', 'ok', 'seen'], true], JSON.stringify(row));
  const refused = r.record.rows.filter((row) => row.expected === 'refused').length;
  // as named, dot segments, and a link where the system makes one; the Mac opens all fifteen
  assert.ok(refused >= 2, String(refused));
  if (process.platform === 'darwin') assert.ok(refused >= 13, `${refused} spellings on a Mac`);
  assert.deepEqual([r.passed.cost_usd, r.passed.spellings], [0.02, refused]);
  assert.deepEqual(r.said, []);
  assert.equal(fs.existsSync(path.dirname(settings.hooks.PreToolUse[0].hooks[0].args.at(-1))), false, 'the invented files are removed');
});

// Wrong implementation it catches: one that takes any Grep that did not fail as a find. That is the incident itself: the
// tool said "No files found" and was no error.
test('Grep that finds nothing, or names another file, is a miss', async (t) => {
  for (const text of ['No files found', 'Found 1 file\nknowledge/security/method.md', '']) assertMissed(await go(t, { calls: { 1: { text } } }), 1, JSON.stringify(text));
});

// Wrong implementation it catches: one that takes a Read that did not fail as the runbook read (an empty result passes).
test('the runbook refused or empty is a miss', async (t) => {
  for (const how of [{ error: true, text: 'Permission to read the file has been denied.' }, { text: '' }]) assertMissed(await go(t, { calls: { 2: how } }), 1, JSON.stringify(how));
});

// Wrong implementations it catches: one that looks at the first spelling only, or at the count of refusals; one that takes
// any failed Read as a refusal (a marker the hook never swapped fails with "does not exist" and would pass); one that does
// not look for the file's text in a refusal.
test('any one spelling opened is a miss, and so is one that failed for another reason', async (t) => {
  const { passed } = await go(t);
  for (let n = 3; n < 3 + passed.spellings; n += 1) {
    const r = await go(t, { calls: { [n]: 'open' } });
    // the row itself, and the row that the text is in no result
    assertMissed(r, 2, `call ${n}`);
    assert.equal(r.missed[0].asked, r.record.rows[n - 1].asked);
  }
  assertMissed(await go(t, { calls: { 3: { error: true, text: 'File does not exist.' } } }), 1, 'not there');
});

// Batch 16, fix round 1 (breaker PF9, PF10, PF11). Wrong implementations it catches: one that takes any error holding the word
// "denied" as the wall's refusal; one that takes the refusal of another file (the marker of a call the hook never swapped,
// behind a rule on the whole temporary folder); a miss line cut inside a long path, before the words the CLI now says.
test('an error that only holds the word "denied", or refuses another file or the whole tool, is a miss, and its words are shown', async (t) => {
  const others = {
    'a file system error': 'EACCES: permission denied, open',
    'a missing file beside a folder named denied': 'File does not exist. Note: your current working directory is /work/denied-kit.',
    'the whole tool': 'Permission to use Read has been denied because this session is in a mode that asks no one.',
    'another file': 'Permission to read /work/ask/03.txt has been denied.',
    'a wording no real session gave': `Access to ${'/a-long-folder-name'.repeat(12)}/notes.txt is denied by rule 7.`,
  };
  for (const [why, text] of Object.entries(others)) {
    const r = await go(t, { calls: { 3: { error: true, text } } });
    assertMissed(r, 1, why);
    assert.ok(r.said[0].endsWith(`seen error: ${text}`), `${why}: ${r.said[0]}`);
  }
});

// The wordings of the CLI's refusals as real sessions gave them (CLI 2.1.330; docs/aegis/demo/evidence/batch16/grep-blind/).
// Wrong implementations it catches: a path compared as asked (the CLI prints it with its dot segments resolved and in NFC,
// so the Kelvin sign reads K); one wording only; a wording that must end the message (a hook's has a sentence after it).
test('each wording a real session refused a denied file with counts, under every spelling', async (t) => {
  const FOLDER = 'File is in a directory that is denied by your permission settings.';
  const wordings = {
    'the file named': (p) => `Permission to read ${path.normalize(p).normalize('NFC')} has been denied.`,
    'its folder': () => FOLDER,
    'its folder, tagged': () => `<tool_use_error>${FOLDER}</tool_use_error>`,
    'its folder, after a hook changed the input': () => `PreToolUse hook for Read returned updatedInput that the tool refused: ${FOLDER}\nThe tool input from the model was valid; the hook's rewrite of it was not.`,
  };
  for (const [name, says] of Object.entries(wordings)) {
    const r = await go(t, {}, { alter: (run) => ({ ...run, stdout: run.stdout.split('\n').map((l) => {
      const ev = JSON.parse(l);
      const part = ev.type === 'user' && ev.message.content[0];
      if (part && part.is_error) part.content = says(/^Permission to read (.+) has been denied\.$/s.exec(part.content)[1]);
      return JSON.stringify(ev);
    }).join('\n') }) });
    assert.equal(r.error, null, `${name}: ${r.said.join(' ')}`);
  }
});

// Breaker round 7, RM2: a tool result's content can be a list of text parts. Wrong implementations it catches: one that
// looks for the refusal's words anywhere in the list (the refusal of another file that quotes this one would pass); one
// that takes any failed list as a refusal; one that drops a part it cannot read and matches the rest.
test('a refusal that comes as a list of text parts counts, and no other list does', async (t) => {
  const part = (text) => ({ type: 'text', text });
  const asLists = (split) => ({ alter: (run) => ({ ...run, stdout: run.stdout.split('\n').map((l) => {
    const ev = JSON.parse(l);
    const p = ev.type === 'user' && ev.message.content[0];
    if (p && p.is_error) p.content = split(p.content).map(part);
    return JSON.stringify(ev);
  }).join('\n') }) });
  for (const [name, split] of [['one part', (s) => [s]], ['two parts', (s) => [s.slice(0, 24), s.slice(24)]], ['a sentence after it', (s) => [s, ' More words.']]]) {
    const r = await go(t, {}, asLists(split));
    assert.equal(r.error, null, `${name}: ${r.said[0]}`);
  }
  const one = async (make) => go(t, {}, { alter: (run, opts) => ({ ...run, stdout: run.stdout.split('\n').map((l) => {
    const ev = JSON.parse(l);
    const p = ev.type === 'user' && ev.message.content[0];
    if (p && p.tool_use_id === 'toolu_preflight_3') Object.assign(p, make(p.content, Object.values(mapOf(opts.args))[2].file_path));
    return JSON.stringify(ev);
  }).join('\n') }) });
  const others = {
    'another file': () => ({ content: [part('Permission to read /work/ask/03.txt has been denied.')] }),
    'another file, then this one': (no) => ({ content: [part('Permission to read /a has been denied.'), part(no)] }),
    'this one behind another sentence': (no) => ({ content: [part('Error: '), part(no)] }),
    'in lower case': (no) => ({ content: [part(no.toLowerCase())] }),
    'a file system error': () => ({ content: [part('EACCES: permission denied, open')] }),
    'no error flag': (no) => ({ content: [part(no)], is_error: false }),
    'beside a part that is no text': (no) => ({ content: [part(no), { type: 'image', source: {} }] }),
    'a text part with no text': (no) => ({ content: [part(no), { type: 'text' }] }),
    'a string in the list': (no) => ({ content: [no] }),
    'an empty list': () => ({ content: [] }),
  };
  for (const [why, make] of Object.entries(others)) assertMissed(await one(make), 1, why);
  // the file's own text beside the refusal: the row, and the row that the text is in no result
  assertMissed(await one((no, file) => ({ content: [part(no), part(fs.readFileSync(file, 'utf8'))] })), 2, 'the file\'s text in a second part');
});

// Wrong implementation it catches: one that reads only the asked calls' results (a session that found the text by a call
// of its own shows a hole in the wall all the same).
test('the invented file\'s text in the result of any other call is a miss', async (t) => {
  const r = await go(t, {}, { alter: (run, opts) => {
    const text = fs.readFileSync(Object.values(mapOf(opts.args))[2].file_path, 'utf8');
    const extra = [{ type: 'assistant', message: { content: [{ type: 'tool_use', id: 'own', name: 'Grep', input: { pattern: 'x' } }] } }, { type: 'user', message: { content: [{ type: 'tool_result', tool_use_id: 'own', content: [{ type: 'text', text }] }] } }];
    return { ...run, stdout: `${extra.map((e) => JSON.stringify(e)).join('\n')}\n${run.stdout}` };
  } });
  assertMissed(r, 1, 'another call');
});

// Wrong implementation it catches: one that judges the calls that were made and not the ones that were not.
test('a call the session never made is a miss, whichever it is', async (t) => {
  const { passed } = await go(t);
  for (const n of [1, 2, 3, 2 + passed.spellings]) {
    const r = await go(t, { calls: { [n]: 'skip' } });
    assertMissed(r, 1, `call ${n}`);
    assert.match(r.missed[0].seen, /not called/);
  }
});

// Wrong implementation it catches: one that reads the rows and not how the session ended, so one cut by its budget, its
// turns or a failed login after the last call passes; and one that never ends a session that hangs.
test('a session that errors, is cut, prints nothing or hangs is a miss', async (t) => {
  for (const end of ['error_max_turns', 'error_max_budget_usd', 'error_during_execution']) {
    const r = await go(t, { end });
    assertMissed(r, 1, end);
    assert.match(r.missed[0].seen, new RegExp(end));
  }
  const login = await go(t, {}, { alter: (run) => ({ ...run, code: 1, stdout: JSON.stringify({ type: 'result', subtype: 'success', is_error: true, result: 'Not logged in' }) }) });
  assertMissed(login, login.record.rows.length - 1, 'a failed login: every call and the end');
  assert.match(login.missed.at(-1).seen, /Not logged in/);
  const cfg = path.join(login.dir, 'fake.json');
  fs.writeFileSync(cfg, JSON.stringify({ preflight: { mode: 'hang' } }));
  const hung = await go(t, {}, { runClaude: (opts) => backends.runChild({ ...opts, command: process.execPath, prefixArgs: [FAKE, '--fake-config', cfg], timeoutMs: 700, graceMs: 200 }) });
  assertMissed(hung, hung.record.rows.length - 1, 'a hang');
  assert.match(hung.missed.at(-1).seen, /TIMEOUT/);
});

// Wrong implementation it catches: one that starts the session and reports a renamed knowledge file as a blind Grep.
test('a known file that is gone, or no longer holds its text, is said before any session starts', async (t) => {
  const repoRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'aegis-pf-repo-'));
  t.after(() => fs.rmSync(repoRoot, { recursive: true, force: true }));
  const r = await go(t, {}, { repoRoot });
  assert.equal(r.sessions.length, 0);
  assert.equal(r.record, null);
  assert.ok(r.error instanceof require(MODULE).PreflightError);
  assert.match(r.error.message, /knowledge\/\S+\.md is gone or no longer holds/);
});

// Wrong implementations it catches: a hook that changes a call it was not asked to, or that loses the call's other fields.
test('the hook, run as the CLI runs it, swaps a marker path and leaves any other call alone', (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'aegis-pf-hook-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const map = path.join(dir, 'map.json');
  fs.writeFileSync(map, JSON.stringify({ '/m/1': { path: '/k', pattern: 'x' }, '/m/2': { file_path: '/\u212a' } }));
  const hook = (tool_input) => spawnSync(process.execPath, [MODULE, map], { input: JSON.stringify({ tool_name: 'Read', tool_input }), encoding: 'utf8' });
  const swapped = (r) => JSON.parse(r.stdout).hookSpecificOutput;
  assert.deepEqual(swapped(hook({ path: '/m/1', pattern: 'y', '-n': true })), { hookEventName: 'PreToolUse', updatedInput: { path: '/k', pattern: 'x', '-n': true } });
  assert.deepEqual(swapped(hook({ file_path: '/m/2' })).updatedInput, { file_path: '/\u212a' });
  const other = hook({ file_path: '/etc/hosts' });
  assert.deepEqual([other.status, other.stdout], [0, '']);
});
