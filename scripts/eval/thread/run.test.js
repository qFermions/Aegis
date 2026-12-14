'use strict';
// run.test.js: the thread runner (batch 16, task 20). Every test drives run.js's main with a fake session
// (deps.session.runClaude answering in stream-json), the in-memory fake Slack of fixtures/fakes.js and the judged tests'
// fake claude CLI as the judge, so no model starts and no socket opens. Each test names one wrong runner it catches.

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const run = require('./run.js');
const paths = require('../judged/paths.js');
const { memorySlack, scriptedClaude, answerOf } = require('./fixtures/fakes.js');

const REPO_ROOT = paths.REPO_ROOT;
const DEV = path.join(__dirname, 'dev-threads.jsonl');
const FAKE_CLI = path.join(__dirname, '..', 'judged', 'fixtures', 'fake-claude.js');

function tmp(t) {
  const d = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'aegis-thread-run-')));
  t.after(() => fs.rmSync(d, { recursive: true, force: true }));
  return d;
}
function io() {
  const lines = [];
  const errs = [];
  return { out: (s) => lines.push(s), err: (s) => errs.push(s), lines, errs, text: () => lines.join('\n'), errText: () => errs.join('\n') };
}
// deps that fail the test if anything starts
function inert() {
  const started = [];
  return { started, deps: { session: { runClaude: async () => { started.push('session'); throw new Error('a session started'); } }, startSlack: async () => { started.push('slack'); throw new Error('a fake Slack started'); }, judge: { spawn: () => { started.push('judge'); throw new Error('a judge started'); } } } };
}

test('dry run over the real thread file: plans 30 threads and 78 turns, prints the session and judge commands, starts nothing and makes no folder', async (t) => {
  // catches: a runner that starts the app, a session, the fake Slack or a judge without --execute, or makes --out; and one
  // that counts turns wrongly (78 asker turns, 6 per lane per company split 3 and 3)
  const out = path.join(tmp(t), 'run');
  const o = io();
  const { started, deps } = inert();
  const code = await run.main(['--threads', DEV, '--out', out, '--label', 'dry'], o, deps);
  assert.equal(code, 4, o.errText());
  assert.deepEqual(started, []);
  assert.equal(fs.existsSync(out), false);
  const text = o.text();
  assert.match(text, /DRY RUN/);
  assert.match(text, /threads: 30, turns: 78\b/);
  for (const lane of ['helpdesk', 'security', 'networking', 'infrastructure', 'software']) assert.match(text, new RegExp(`lane ${lane}: 6 threads`));
  assert.match(text, /company demo-company: 15 threads/);
  assert.match(text, /company google-stack: 15 threads/);
  assert.match(text, /images: 6 turns/);
  assert.match(text, /session \(one per turn.*\): claude -p <the turn prompt/);
  assert.match(text, /judge \(one per turn with a reply.*\): claude -p <the judge prompt/);
  assert.match(text, /review\.js approve <draft> --by simulated-reviewer/);
  assert.match(text, /simulated: fake Slack, fake adapters, demo company/);
});

test('--only picks threads, and an id the file does not hold is refused', async (t) => {
  // catches: a runner that ignores --only, or runs everything when an id is mistyped
  const dir = tmp(t);
  const o = io();
  assert.equal(await run.main(['--threads', DEV, '--out', path.join(dir, 'a'), '--label', 'x', '--only', 'th-helpdesk-01,th-security-05'], o, inert().deps), 4, o.errText());
  assert.match(o.text(), /threads: 2, turns: \d+/);
  const bad = io();
  assert.equal(await run.main(['--threads', DEV, '--out', path.join(dir, 'b'), '--label', 'x', '--only', 'th-helpdesk-01,th-nope-99'], bad, inert().deps), 1);
  assert.match(bad.errText(), /th-nope-99/);
});

test('paths: --out inside the repository or holding it, and a thread file sessions are not denied, are refused', async (t) => {
  // catches: a runner that writes its run folder (the app's state folder) where sessions can read it, or reads a thread
  // file from a place no session is denied; and one that checks the path as given but not the file a link points to
  const dir = tmp(t);
  const out = path.join(dir, 'run');
  fs.mkdirSync(out);
  const refused = async (args, re) => {
    const o = io();
    const code = await run.main([...args, '--label', 'x'], o, inert().deps);
    assert.equal(code, 1, `${args.join(' ')}: ${o.text()}`);
    assert.match(o.errText(), re);
  };
  await refused(['--threads', DEV, '--out', path.join(REPO_ROOT, '.aegis-state', 'thread-run')], /inside the repository or holds it/);
  await refused(['--threads', DEV, '--out', path.dirname(REPO_ROOT)], /inside the repository or holds it/);
  // a file outside the repository and outside --out
  const elsewhere = path.join(dir, 'threads.jsonl');
  fs.copyFileSync(DEV, elsewhere);
  await refused(['--threads', elsewhere, '--out', out], /copy it into --out/);
  // inside the repository but not under scripts\/eval/ (no deny rule covers it)
  await refused(['--threads', path.join(REPO_ROOT, 'config', 'demo-company', 'company.json'), '--out', out], /copy it into --out/);
  // a link inside --out to the file outside it: the session is denied the link's folder, not the file it reads
  fs.symlinkSync(elsewhere, path.join(out, 'linked.jsonl'));
  await refused(['--threads', path.join(out, 'linked.jsonl'), '--out', out], /copy it into --out/);
  // the same file copied into --out is taken
  fs.copyFileSync(DEV, path.join(out, 'threads.jsonl'));
  const o = io();
  assert.equal(await run.main(['--threads', path.join(out, 'threads.jsonl'), '--out', out, '--label', 'x'], o, inert().deps), 4, o.errText());
});

test('arguments: each value once, the required ones given, the budget a positive number', async (t) => {
  // catches: a runner that takes a mistyped flag silently or runs with no label or no limit form it can read
  const out = path.join(tmp(t), 'run');
  for (const [args, re] of [
    [['--threads', DEV, '--out', out], /--label is required/],
    [['--threads', DEV, '--out', out, '--label', 'x', '--label', 'y'], /given twice/],
    [['--threads', DEV, '--out', out, '--label', 'x', '--budget-usd', '0'], /--budget-usd/],
    [['--threads', DEV, '--out', out, '--label', 'x', '--bogus'], /unknown argument --bogus/],
  ]) {
    const o = io();
    assert.equal(await run.main(args, o, inert().deps), 1, args.join(' '));
    assert.match(o.errText(), re);
  }
});
