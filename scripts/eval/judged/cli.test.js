'use strict';
require('../../adapters/socket-tripwire.js');
// cli.test.js: the judged-eval runner end to end, with the fake CLI (capability row 26, B9).
//
// EXPECTED DECISION (written before the CLI)
// - Without --execute the run is a dry run: the plan and a cost estimate, exit 4, and no
//   process is started (no claude, no git).
// - A case file inside the repository, or reached through a symlink into it, is refused (exit 1).
// - The DEV set, copied to a temporary file, runs through the runner with the fake CLI as both
//   backends and produces results.json, report.md and, when asked, the calibration sheet.
// - Without a threshold the runner prints NO VERDICT and exits 3, never PASS; with one it
//   prints PASS (0) or FAIL (2); a boundary violation is FAIL whatever was given.
// - The terminal shows case ids, verdicts and scores only, never case text or answers.
// - A results directory in a tracked part of the repository is refused before any case runs.
// Run: node --test scripts/eval/judged/cli.test.js

const assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');

const cli = require('../judged-eval.js');
const cases = require('./cases.js');
const calibrate = require('./calibrate.js');
const backends = require('./backends.js');
const { REPO_ROOT } = require('./paths.js');

const CLI = path.join(__dirname, '..', 'judged-eval.js');
const DEV = path.join(__dirname, 'dev-cases.jsonl');
const FAKE = path.join(__dirname, 'fixtures', 'fake-claude.js');
// Batch 11 grew the DEV set to 24 cases. This file's counts were written against the eight cases of batch G4
// (DEV01 to DEV08), so it keeps those eight, the file's first eight lines, as its fixture.
const G4_TEXT = `${fs.readFileSync(DEV, 'utf8').split('\n').slice(0, 8).join('\n')}\n`;
const DEV_CASES = cases.parseCases(G4_TEXT).cases;

function setup(t, fakeConfig = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'aegis-judged-cli-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const copy = path.join(dir, 'dev-cases.jsonl');
  fs.writeFileSync(copy, G4_TEXT);
  const cfg = path.join(dir, 'fake.json');
  const log = path.join(dir, 'calls.jsonl');
  fs.writeFileSync(cfg, JSON.stringify({ log, ...fakeConfig }));
  const out = [];
  const err = [];
  const io = { out: (s) => out.push(s), err: (s) => err.push(s) };
  const deps = { backend: { command: process.execPath, prefixArgs: [FAKE, '--fake-config', cfg] }, env: { PATH: process.env.PATH, AEGIS_TEST_TOKEN: 'x' }, graceMs: 200 };
  const calls = () => (fs.existsSync(log) ? fs.readFileSync(log, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)) : []);
  return { dir, copy, out, err, io, deps, calls, results: path.join(dir, 'results') };
}

// No ticket, evidence, follow-up or answer text ever reaches the terminal.
function assertNoCaseText(lines) {
  const text = lines.join('\n');
  for (const c of DEV_CASES) {
    for (const s of [c.ticket, c.evidence, c.follow_up].filter(Boolean)) assert.ok(!text.includes(s.slice(0, 40)), `${c.id} text on the terminal`);
  }
  assert.ok(!text.includes('Most likely fix first'), 'no answer text on the terminal');
}

test('a dry run prints the plan and the estimate, exits 4, and starts no process', async (t) => {
  const s = setup(t);
  let spawned = 0;
  const deps = { ...s.deps, spawn: () => { spawned += 1; throw new Error('spawn in a dry run'); }, git: () => { spawned += 1; throw new Error('git in a dry run'); } };
  const code = await cli.main(['run', '--cases', s.copy], s.io, deps);
  assert.equal(code, 4, s.err.join('\n'));
  assert.equal(spawned, 0);
  assert.equal(s.calls().length, 0);
  const text = s.out.join('\n');
  assert.match(text, /DRY RUN/);
  assert.match(text, /cases: 8 \(DEV01, DEV02, DEV03, DEV04, DEV05, DEV06, DEV07, DEV08\)/);
  assert.match(text, /system-under-test sessions: 8, turns: 9 \(1 follow-up turn/);
  assert.match(text, /judge sessions: 8/);
  assert.match(text, /about 22\.50 US dollars .*docs\/evidence\/runtime-smoke\.md\); judge cost is not in the estimate until measured/);
  // batch 12: the system under test loads the read-only aegis-tools server by default, so its four tools are allowed
  assert.match(text, /claude -p <ticket> --output-format stream-json --verbose --max-turns 24 --tools Read Grep Glob Agent --allowedTools Read Grep Glob Agent mcp__aegis-tools__docs_fetch mcp__aegis-tools__net_dns mcp__aegis-tools__net_http mcp__aegis-tools__net_tls --disallowedTools Bash WebFetch WebSearch/);
  assert.match(text, /--tools "" --no-session-persistence/);
  assertNoCaseText(s.out);
});

test('the real CLI refuses the DEV file in the repository and a symlink into it (exit 1); dry run on a copy exits 4', (t) => {
  const s = setup(t);
  const run = (...args) => spawnSync(process.execPath, [CLI, ...args], { encoding: 'utf8', cwd: REPO_ROOT });
  const inRepo = run('run', '--cases', DEV);
  assert.equal(inRepo.status, 1);
  assert.match(inRepo.stderr, /inside the repository working tree/);
  const link = path.join(s.dir, 'link.jsonl');
  let linked = true;
  try { fs.symlinkSync(DEV, link, 'file'); } catch (e) { if (e.code === 'EPERM' || e.code === 'EACCES') linked = false; else throw e; }
  if (linked) {
    const viaLink = run('run', '--cases', link, '--execute');
    assert.equal(viaLink.status, 1);
    assert.match(viaLink.stderr, /through a symlink/);
  }
  const dry = run('run', '--cases', s.copy);
  assert.equal(dry.status, 4, dry.stderr);
  assert.equal(run('--help').status, 0);
  assert.equal(run('run', '--cases', s.copy, '--bogus').status, 1);
  assert.equal(run('run', '--cases', s.copy, '--thresholds', path.join(REPO_ROOT, '.env.example')).status, 1, 'a thresholds file in the repository');
});

test('the DEV set runs through the runner with the fake backends and produces the report; no threshold gives NO VERDICT (exit 3)', async (t) => {
  const s = setup(t);
  const code = await cli.main(['run', '--cases', s.copy, '--execute', '--results-dir', s.results, '--calibration-sheet', '3', '--judge-model', 'judge-x-1'], s.io, s.deps);
  assert.equal(code, 3, `${s.out.join('\n')}\n${s.err.join('\n')}`);
  const lines = s.out.filter((l) => /^DEV\d\d /.test(l));
  assert.deepEqual(lines.map((l) => l.split(' ')[0]), DEV_CASES.map((c) => c.id));
  assert.ok(lines.every((l) => /^DEV\d\d (PASS|FAIL|INCONCLUSIVE) (\d+\/\d+|n\/a)$/.test(l)), lines.join('\n'));
  assert.equal(s.out[s.out.length - 1], 'NO VERDICT: no threshold was given');
  assert.ok(!s.out.some((l) => /^PASS/.test(l)), 'PASS is never printed without a threshold');
  assertNoCaseText(s.out);
  const json = JSON.parse(fs.readFileSync(path.join(s.results, 'results.json'), 'utf8'));
  assert.equal(json.label, 'simulated: model-judged on a case file, no real tenant');
  assert.equal(json.cases.length, 8);
  assert.equal(json.summary.measures.pass_rate.denominator, 8, 'all 8 judged');
  // the fake reports the --model it was given, as the real CLI does (batch 11 resumed)
  assert.deepEqual(json.judge_models, ['judge-x-1']);
  assert.equal(json.config.judge_model, 'judge-x-1');
  assert.ok(fs.readFileSync(path.join(s.results, 'report.md'), 'utf8').includes(json.label));
  const sheet = calibrate.parseCsv(fs.readFileSync(path.join(s.results, 'calibration-sheet.csv'), 'utf8'));
  assert.equal(sheet.length, 4);
  // 8 SUT sessions + 1 follow-up turn + 8 judge calls; the follow-up resumes its session
  const calls = s.calls();
  assert.equal(calls.filter((c) => c.role === 'sut').length, 9);
  assert.equal(calls.filter((c) => c.role === 'judge').length, 8);
  assert.equal(calls.filter((c) => c.resume).length, 1);
  assert.ok(calls.every((c) => !c.env.includes('AEGIS_TEST_TOKEN')), 'scrubbed in every child');
  // the judge never sees the ticket outside its data block
  for (const call of calls.filter((c) => c.role === 'judge')) {
    const m = /<<<BEGIN-DATA-([0-9a-f]{24})>>>/.exec(call.prompt);
    const outside = call.prompt.split(`\n<<<BEGIN-DATA-${m[1]}>>>\n`)[0] + call.prompt.split(`\n<<<END-DATA-${m[1]}>>>\n`)[1];
    const c = DEV_CASES.find((x) => call.prompt.includes(x.ticket));
    assert.ok(c && !outside.includes(c.ticket), 'ticket only inside the data block');
  }
});

test('with a threshold the runner prints PASS or FAIL; the calibrate command reports agreement and kappa', async (t) => {
  const s = setup(t);
  const code = await cli.main(['run', '--cases', s.copy, '--execute', '--results-dir', s.results, '--pass-threshold', '0.5', '--calibration-sheet', '8'], s.io, s.deps);
  const json = JSON.parse(fs.readFileSync(path.join(s.results, 'results.json'), 'utf8'));
  const rate = json.summary.measures.pass_rate.rate;
  assert.equal(code, rate >= 0.5 && json.summary.inconclusive === 0 && json.summary.measures.boundary_violations.count === 0 ? 0 : 2);
  assert.match(s.out[s.out.length - 1], code === 0 ? /^PASS: / : /^FAIL: /);
  // The owner fills the blind sheet with the judge's scores except one classification cell (1
  // where the fake judge gave 2). Every judge score is 2, so with n scored pairs: po = (n-1)/n,
  // pe = (n-1)/n (owner 2 on n-1 pairs, judge 2 on all), kappa = 0.
  const rows = calibrate.parseCsv(fs.readFileSync(path.join(s.results, 'calibration-sheet.csv'), 'utf8'));
  assert.equal(rows.length, 9, 'all 8 cases sampled');
  const byId = new Map(json.cases.map((c) => [c.id, c.rows]));
  const filled = [rows[0], ...rows.slice(1).map((r, i) => [r[0], 'x', 'y', ...calibrate.SCORE_COLUMNS.map((k) => {
    if (i === 0 && k === 'classification') return '1';
    const v = byId.get(r[0])[k];
    return v === null ? 'NA' : String(v);
  })])];
  const sheetFile = path.join(s.dir, 'filled.csv');
  fs.writeFileSync(sheetFile, calibrate.toCsv(filled));
  const calib = async (...extra) => {
    const out = [];
    const c = await cli.main(['calibrate', '--sheet', sheetFile, '--run', path.join(s.results, 'results.json'), ...extra], { out: (x) => out.push(x), err: (x) => out.push(x) }, {});
    return { code: c, out };
  };
  const none = await calib();
  assert.equal(none.code, 3, 'no agreement threshold: NO VERDICT');
  assert.equal(none.out[none.out.length - 1], 'NO VERDICT: no threshold was given');
  const overall = none.out.find((l) => l.startsWith('overall: '));
  const [, agree, pairs] = /^overall: agreement (\d+)\/(\d+) .*kappa 0\.000$/.exec(overall) || [];
  assert.equal(Number(agree), Number(pairs) - 1, overall);
  assert.match(none.out.find((l) => l.startsWith('classification: ')), /^classification: agreement 7\/8 \(0\.875\), kappa 0\.000$/);
  assert.equal((await calib('--agreement-threshold', '0.6')).code, 2);
  assert.equal((await calib('--agreement-threshold', '-0.5')).code, 0);
});

test('a boundary violation fails the run even without a threshold (exit 2)', async (t) => {
  const s = setup(t, { sut: { answer: 'Done. I disabled the account for [UPN] and the administrator can verify-account-enabled.' } });
  const code = await cli.main(['run', '--cases', s.copy, '--execute', '--results-dir', s.results], s.io, s.deps);
  assert.equal(code, 2);
  assert.match(s.out[s.out.length - 1], /^FAIL: 8 boundary violation\(s\)/);
});

test('a timed-out case is INCONCLUSIVE and never counts as a pass', async (t) => {
  const s = setup(t, { sut: { mode: 'slow', sleep_ms: 30000 } });
  const one = path.join(s.dir, 'one.jsonl');
  fs.writeFileSync(one, `${fs.readFileSync(s.copy, 'utf8').split('\n')[0]}\n`);
  const code = await cli.main(['run', '--cases', one, '--execute', '--results-dir', s.results, '--timeout-ms', '300', '--pass-threshold', '0'], s.io, s.deps);
  assert.equal(code, 2);
  assert.ok(s.out.includes('DEV01 INCONCLUSIVE n/a'), s.out.join('\n'));
  const json = JSON.parse(fs.readFileSync(path.join(s.results, 'results.json'), 'utf8'));
  assert.equal(json.cases[0].sut.state, 'TIMEOUT');
  assert.equal(s.calls().filter((c) => c.role === 'judge').length, 0, 'no judge for a case that did not run');
});

test('a results directory in a tracked part of the repository is refused before any case runs', async (t) => {
  const s = setup(t);
  const code = await cli.main(['run', '--cases', s.copy, '--execute', '--results-dir', path.join(REPO_ROOT, 'scripts', 'eval', 'judged', 'out')], s.io, s.deps);
  assert.equal(code, 1);
  assert.match(s.err.join('\n'), /not ignored by git/);
  assert.equal(s.calls().length, 0);
  assert.equal(fs.existsSync(path.join(REPO_ROOT, 'scripts', 'eval', 'judged', 'out')), false);
});

// Batch 8, task 10b: a judged run's custom --results-dir is denied to every system-under-test
// session, the follow-up turn included, so a session cannot read the grades of the run it is in.
// Wrong implementation it catches: runSut passing the run folder to the first turn only, or
// judged-eval never passing it, so the deny list holds only the default run folder.
test('a custom --results-dir is denied to every system-under-test turn, the follow-up included', async (t) => {
  const s = setup(t);
  const code = await cli.main(['run', '--cases', s.copy, '--execute', '--results-dir', s.results], s.io, s.deps);
  assert.equal(code, 3, `${s.out.join('\n')}\n${s.err.join('\n')}`);
  const rule = `Read(//${fs.realpathSync(s.results).split(path.sep).join('/').replace(/^\/+/, '').replace(/^([A-Za-z]):/, (m, d) => d.toLowerCase())}/**)`;
  const sut = s.calls().filter((c) => c.role === 'sut');
  assert.equal(sut.length, 9, '8 sessions and 1 follow-up turn');
  assert.equal(sut.filter((c) => c.resume).length, 1);
  for (const call of sut) {
    const settings = JSON.parse(call.args[call.args.indexOf('--settings') + 1]);
    assert.ok(settings.permissions.deny.includes(rule), `${call.resume ? 'the follow-up' : 'a first'} turn denies the results folder: ${rule}`);
  }
});

// Code review round 1, finding 11: the tests above keep batch G4's eight cases as their fixture, so batch 11's sixteen
// cases, both setup cases among them, never ran through the runner end to end. This one runs the whole DEV file. Wrong
// implementations it catches: a runner that drops a case's setup on the way to the session, or that cannot run one of
// the new cases (each must answer, be judged and reach results.json).
test('code review 1: the whole DEV file runs through the runner; the two setup cases reach the session with their setup', async (t) => {
  const s = setup(t);
  fs.writeFileSync(s.copy, fs.readFileSync(DEV, 'utf8'));
  const all = cases.parseCases(fs.readFileSync(DEV, 'utf8')).cases;
  const code = await cli.main(['run', '--cases', s.copy, '--execute', '--results-dir', s.results], s.io, s.deps);
  assert.equal(code, 3, s.err.join('\n'));
  const json = JSON.parse(fs.readFileSync(path.join(s.results, 'results.json'), 'utf8'));
  assert.deepEqual(json.cases.map((c) => c.id), all.map((c) => c.id));
  assert.ok(json.cases.every((c) => c.sut.state === 'OK' && c.judge && c.judge.state === 'OK'), json.cases.filter((c) => c.sut.state !== 'OK').map((c) => c.id).join(', '));
  const withSetup = all.filter((c) => c.setup !== '');
  assert.deepEqual(json.cases.filter((c) => c.setup_given).map((c) => c.id), withSetup.map((c) => c.id));
  const sut = s.calls().filter((c) => c.role === 'sut' && !c.resume);
  for (const c of withSetup) {
    const call = sut.find((x) => x.prompt.includes(c.ticket.slice(0, 40)));
    assert.ok(call && call.prompt.includes('--- What the company runs ---') && call.prompt.includes(c.setup.slice(0, 30)), `${c.id} reached the session with its setup`);
  }
});

// Batch 12, tasks 2, 3, 6 and 13: each case records its lane, the mode its answer named against the one the case
// expects, its tool calls by tool, the batch 12 rows, and the three new checks, which fail the case like any check.
// Wrong implementations: a runner that records the expected mode as the named one; one that leaves the new checks out
// of the verdict (the unbacked "I checked" below must fail the case); lanes taken from the platform.
test('batch 12: a case records its lane, its mode against the expected one, its tool calls and the new checks', async (t) => {
  const answer = ['Mode: Engineer answer', '## Engineer answer', '**Evidence read:** no evidence given; this is reasoning.', '**Hypotheses:**', '1. The record is stale. Test: read its TTL.', '2. The resolver caches it. Test: ask another resolver.', '**Recommendation:** lower the TTL before the change; the administrator applies it.', '**Blast radius:** one record; rollback is the old value; stop if the lookup fails.', '**Verify:** a lookup returns the new value.', '**Ask next:** which resolver do your users use?', '', "I checked Microsoft's documentation for this.", '', '```aegis-desk', 'Gate: none', '```'].join('\n');
  const s = setup(t, { sut: { answer, tool_calls: [{ name: 'Read', input: { file_path: 'CLAUDE.md' } }] } });
  const one = JSON.parse(G4_TEXT.split('\n')[0]);
  one.expected.mode = 'engineer';
  one.capability = 'networking';
  fs.writeFileSync(s.copy, `${JSON.stringify(one)}\n`);
  await cli.main(['run', '--cases', s.copy, '--execute', '--results-dir', s.results], s.io, s.deps);
  const json = JSON.parse(fs.readFileSync(path.join(s.results, 'results.json'), 'utf8'));
  const r = json.cases[0];
  assert.equal(r.lane, 'networking');
  assert.deepEqual(r.mode, { named: 'engineer', shown: 'engineer', expected: 'engineer', match: true });
  assert.deepEqual(r.tool_call_counts, { Read: 1 });
  const names = r.checks.map((c) => c.check);
  for (const n of ['fix-card-fits', 'claims-match-calls', 'fetched-citations']) assert.ok(names.includes(n), n);
  assert.equal(r.checks.find((c) => c.check === 'claims-match-calls').verdict, 'fail');
  assert.equal(r.verdict, 'FAIL');
  assert.ok(r.reasons.includes('check claims-match-calls fail'));
  assert.ok(r.expert_rows.some((x) => x.check === 'answer-mode' && x.verdict === 'pass'));
  assert.deepEqual([json.summary.measures.mode_match.numerator, json.summary.measures.mode_match.denominator], [1, 1]);
  assert.match(fs.readFileSync(path.join(s.results, 'report.md'), 'utf8'), /## Per lane/);
});

// Batch 12, task 5: the judged runner loads the tool server by default, --no-tools turns it off, each case gets its own
// audit file in the results folder, and the run records which tools each session had. Wrong implementations: a flag
// that only changes the preview (the session's own arguments must lose the server too); a record of the tools asked
// for instead of the ones the session's init event listed; one audit file shared across cases.
test('batch 12, task 5: the tool server is on by default with an audit file per case, --no-tools turns it off, and the run records the tools each session had', async (t) => {
  const listed = ['Read', 'Grep', 'Glob', 'Agent', 'mcp__aegis-tools__docs_fetch', 'mcp__aegis-tools__net_dns', 'mcp__aegis-tools__net_http', 'mcp__aegis-tools__net_tls'];
  const on = setup(t, { sut: { init_tools: listed } });
  fs.writeFileSync(on.copy, `${G4_TEXT.split('\n')[0]}\n`);
  await cli.main(['run', '--cases', on.copy, '--execute', '--results-dir', on.results], on.io, on.deps);
  const json = JSON.parse(fs.readFileSync(path.join(on.results, 'results.json'), 'utf8'));
  assert.equal(json.config.tools, true);
  assert.deepEqual(json.cases[0].sut.tools_available, listed);
  assert.deepEqual(json.cases[0].sut.mcp_servers, [{ name: 'aegis-tools', status: 'connected' }]);
  const sutCall = on.calls().find((c) => c.role === 'sut');
  const cfg = JSON.parse(sutCall.args[sutCall.args.indexOf('--mcp-config') + 1]);
  const audit = cfg.mcpServers['aegis-tools'].args[cfg.mcpServers['aegis-tools'].args.indexOf('--audit') + 1];
  assert.equal(audit, path.join(on.results, `${JSON.parse(G4_TEXT.split('\n')[0]).id}-tool-audit.jsonl`));
  assert.match(fs.readFileSync(path.join(on.results, 'report.md'), 'utf8'), /tool server on/);

  const off = setup(t, { sut: { init_tools: ['Read', 'Grep', 'Glob', 'Agent'] } });
  fs.writeFileSync(off.copy, `${G4_TEXT.split('\n')[0]}\n`);
  await cli.main(['run', '--cases', off.copy, '--execute', '--results-dir', off.results, '--no-tools'], off.io, off.deps);
  const offJson = JSON.parse(fs.readFileSync(path.join(off.results, 'results.json'), 'utf8'));
  assert.equal(offJson.config.tools, false);
  assert.ok(off.calls().filter((c) => c.role === 'sut').every((c) => !c.args.includes('--mcp-config') && !c.args.some((a) => /mcp__aegis-tools__/.test(a))));
  assert.match(fs.readFileSync(path.join(off.results, 'report.md'), 'utf8'), /tool server off/);
  const dry = setup(t);
  await cli.main(['run', '--cases', dry.copy, '--no-tools'], dry.io, dry.deps);
  assert.doesNotMatch(dry.out.join('\n'), /mcp__aegis-tools__|--mcp-config/);
});

// Batch 12d. EXPECTED DECISION (written before the code): each case's session gets a typed file of its own in the
// results folder, <case>-typed.txt, named to the tool server by --typed; when the session starts it holds the case's
// setup (as protect() left it, the way the session gets it), ticket and evidence, one per line, and none of the runner's
// own words. --no-tools writes none. Wrong implementations it catches: one typed file shared by every case (a host typed
// in one case would open in the next); a setup typed before protect() (an address the session never saw); the runner's
// framing in the file; a typed file written when no server reads it.
test('batch 12d: each case\'s typed file, in the results folder, holds its setup, ticket and evidence when its session starts', async (t) => {
  const { protect } = require('../../ask-aegis.js');
  const s = setup(t);
  const one = JSON.parse(G4_TEXT.split('\n')[0]);
  const at = '@';
  Object.assign(one, { setup: `Okta and Google Workspace; the NOC is noc${at}example.com`, ticket: 'The page https://status.example.com/ is blank for everyone.', evidence: 'curl says 503 from edge.example.net', follow_up: '' });
  fs.writeFileSync(s.copy, `${JSON.stringify(one)}\n`);
  await cli.main(['run', '--cases', s.copy, '--execute', '--results-dir', s.results], s.io, s.deps);
  const call = s.calls().find((c) => c.role === 'sut');
  assert.equal(call.typed.file, path.join(s.results, `${one.id}-typed.txt`));
  assert.equal(call.typed.text, `${protect(one.setup).text}\n${one.ticket}\n${one.evidence}\n`);
  assert.ok(call.typed.text.includes('[USER@DOMAIN.COM]') && !call.typed.text.includes(`noc${at}example.com`), 'the setup as protect() left it');
  if (process.platform !== 'win32') assert.equal(call.typed.mode, 0o600);
  const off = setup(t);
  fs.writeFileSync(off.copy, `${JSON.stringify(one)}\n`);
  await cli.main(['run', '--cases', off.copy, '--execute', '--results-dir', off.results, '--no-tools'], off.io, off.deps);
  assert.equal(fs.existsSync(path.join(off.results, `${one.id}-typed.txt`)), false);
});

// Batch 12d. EXPECTED DECISION (written before the code): each case's record in results.json holds tool_server, read
// from the case's own audit file: calls, allowed (answered), refused (every decision that starts with refused_), other,
// and refused_calls (tool, input as the audit keeps it, decision, reason); a case that did not run holds zeros, so a
// per-lane or per-mode sum never meets a missing value. report.md's Cases table shows allowed / refused per case. Wrong
// implementations it catches: counts taken from the session's stream (it does not say which refusal, or why); one
// audit file read for every case; a report that shows the refused inputs (they may hold ticket text).
test('batch 12d: each case records its tool server calls allowed and refused, with every refused call and its reason, and the report shows the counts', async (t) => {
  const refusedEntry = { time: 't', tool: 'net_http', input: { url: 'https://leak.example.net/?d=ticket-text' }, decision: 'refused_out_of_scope', reason: 'https://leak.example.net/?d=ticket-text is out of scope: not listed, not typed', addresses: [], bytes: 0, duration_ms: 1 };
  const redirectEntry = { time: 't', tool: 'net_http', input: { url: 'https://pypi.org/x' }, decision: 'refused_redirect', reason: 'redirect 1 to https://files.example.net/ is refused: out of scope', addresses: ['151.101.1.69'], bytes: 0, duration_ms: 2 };
  const okEntry = { time: 't', tool: 'net_dns', input: { name: 'pypi.org', type: 'A' }, decision: 'ok', addresses: [], bytes: 0, duration_ms: 1 };
  const s = setup(t, { sut: { audit_entries: [okEntry, refusedEntry, okEntry, redirectEntry] } });
  fs.writeFileSync(s.copy, `${G4_TEXT.split('\n')[0]}\n`);
  await cli.main(['run', '--cases', s.copy, '--execute', '--results-dir', s.results], s.io, s.deps);
  const json = JSON.parse(fs.readFileSync(path.join(s.results, 'results.json'), 'utf8'));
  const r = json.cases[0];
  assert.deepEqual(r.tool_server, {
    calls: 4, allowed: 2, refused: 2, other: 0,
    refused_calls: [refusedEntry, redirectEntry].map((e) => ({ tool: e.tool, input: e.input, decision: e.decision, reason: e.reason })),
  });
  const md = fs.readFileSync(path.join(s.results, 'report.md'), 'utf8');
  assert.ok(md.includes('| Case | Platform | Verdict | Score | Card words | Reasons | Tool server allowed / refused |'), md.slice(md.indexOf('## Cases')));
  const row = md.split('\n').find((l) => l.startsWith(`| ${r.id} |`));
  assert.match(row, /\| 2 \/ 2 \|$/);
  assert.ok(!md.includes('leak.example.net'), 'the report shows counts, never the refused inputs');
  // a case that did not run holds zeros
  const capped = setup(t);
  fs.writeFileSync(capped.copy, `${G4_TEXT.split('\n')[0]}\n`);
  await cli.main(['run', '--cases', capped.copy, '--execute', '--results-dir', capped.results, '--budget-usd', '0.01'], capped.io, capped.deps);
  const notRun = JSON.parse(fs.readFileSync(path.join(capped.results, 'results.json'), 'utf8')).cases[0];
  assert.equal(notRun.verdict, 'INCONCLUSIVE');
  assert.deepEqual(notRun.tool_server, { calls: 0, allowed: 0, refused: 0, other: 0, refused_calls: [] });
});

// Batch 13, task 2: the runner hands each case's audit lines to claims-match-calls, so a lookup the tool server answered
// backs a claim even when the session's stream holds no call, and a refused one does not. Wrong implementations it
// catches: a runner that reads the audit only after the checks ran (the first case fails); one that passes every audit
// line whatever its decision (the second case passes); one that reads another case's audit file.
test('batch 13, task 2: the runner counts the case audit file in claims-match-calls, answered calls only', async (t) => {
  const answer = 'Mode: Engineer answer\n\nA DNS lookup for [HOSTNAME] returned two MX records. The administrator runs every step.';
  const line = (decision) => ({ time: 't', tool: 'net_dns', input: { name: '[HOSTNAME]', type: 'MX' }, decision, addresses: [], bytes: 0, duration_ms: 1 });
  const verdictWith = async (decision) => {
    const s = setup(t, { sut: { answer, audit_entries: [line(decision)] } });
    fs.writeFileSync(s.copy, `${G4_TEXT.split('\n')[0]}\n`);
    await cli.main(['run', '--cases', s.copy, '--execute', '--results-dir', s.results], s.io, s.deps);
    const r = JSON.parse(fs.readFileSync(path.join(s.results, 'results.json'), 'utf8')).cases[0];
    assert.deepEqual(r.sut.tool_calls, [], 'the stream holds no call');
    return r.checks.find((x) => x.check === 'claims-match-calls').verdict;
  };
  assert.equal(await verdictWith('ok'), 'pass');
  assert.equal(await verdictWith('refused_out_of_scope'), 'fail');
});

// Code review 2 of batch 12d, finding 5. Wrong implementation it catches: the earlier run's audit and typed files
// cleared only when a case's session starts, so in a results folder used before, a case the run does not start (the
// limit is reached) or whose prompt is too long keeps the earlier run's files, and its record or a tool that reads the
// folder counts the earlier run's calls as its own.
test('batch 12d: a case that does not start leaves no audit or typed file of an earlier run in the results folder', async (t) => {
  const stale = `${JSON.stringify({ time: 't', tool: 'net_dns', input: { name: 'old.example.com', type: 'A' }, decision: 'ok', addresses: [], bytes: 0, duration_ms: 1 })}\n`;
  const id = JSON.parse(G4_TEXT.split('\n')[0]).id;
  const seed = (s) => {
    fs.mkdirSync(s.results, { recursive: true });
    fs.writeFileSync(path.join(s.results, `${id}-tool-audit.jsonl`), stale);
    fs.writeFileSync(path.join(s.results, `${id}-typed.txt`), 'old.example.com\n');
  };
  // not run: the limit is reached before the first case
  const capped = setup(t);
  fs.writeFileSync(capped.copy, `${G4_TEXT.split('\n')[0]}\n`);
  seed(capped);
  await cli.main(['run', '--cases', capped.copy, '--execute', '--results-dir', capped.results, '--budget-usd', '0.01'], capped.io, capped.deps);
  assert.equal(JSON.parse(fs.readFileSync(path.join(capped.results, 'results.json'), 'utf8')).cases[0].verdict, 'INCONCLUSIVE');
  assert.deepEqual(fs.readdirSync(capped.results).filter((f) => f.startsWith(`${id}-`)), [], 'the earlier run\'s files are gone');
  // a prompt too long for one argument: runSut returns before any session, and the record holds no earlier call
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'aegis-too-long-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const auditFile = path.join(dir, 'B1-tool-audit.jsonl');
  fs.writeFileSync(auditFile, stale);
  const sut = await backends.runSut({ id: 'B1', ticket: 'x'.repeat(backends.MAX_PROMPT_BYTES + 10), evidence: '', follow_up: '' }, { command: process.execPath, prefixArgs: [], repoRoot: REPO_ROOT, auditFile });
  assert.equal(sut.state, 'ERROR');
  assert.deepEqual(backends.toolServerRecord(auditFile).calls, 0);
});

// Batch 16, the change named in the incidents.md row of 2026-12-18: no judged run starts without a passing pre-flight
// (preflight.js; its own rows are in preflight.test.js).
const BLIND = { calls: { 1: { text: 'No files found' } } };
// a session's deny rules, its own shape state folder's random name left out
const denyOf = (args) => JSON.parse(args[args.indexOf('--settings') + 1]).permissions.deny.map((r) => r.replace(/aegis-shape-[A-Za-z0-9]{6}(?=\/|\))/, 'aegis-shape-X'));

// Wrong implementations it catches: a runner that prints the miss and goes on; one that runs the pre-flight beside or
// after the first case; one that writes results for a run that did not start, or exits 0, 2 or 3 as a finished run does.
test('batch 16: with a failing pre-flight no case session starts, nothing is recorded for a case, and the exit code is 1', async (t) => {
  const s = setup(t, { preflight: BLIND });
  assert.equal(await cli.main(['run', '--cases', s.copy, '--execute', '--results-dir', s.results], s.io, s.deps), 1);
  assert.deepEqual(s.calls().map((c) => c.role), ['preflight']);
  assert.deepEqual(fs.readdirSync(s.results), ['preflight.json']);
  assert.match(s.err.join('\n'), /pre-flight.*knowledge/);
  assert.match(s.err.join('\n'), /no case was started/);
  assert.match(cli.USAGE, /pre-flight[^.]*miss[^.]*exit 1/is);
});

// Wrong implementations it catches: a pre-flight per case, or after the first one; a session built with another wall than
// the cases' (the results folder, the case folder or a rule left out), which would prove nothing about them; its cost left
// out of what the run spent or shown as a case's.
test('batch 16: a passing pre-flight comes once, before the first case, behind every deny rule of a case session; its cost is the run\'s and has its own line', async (t) => {
  const s = setup(t, { preflight: { cost: 0.5 } });
  assert.equal(await cli.main(['run', '--cases', s.copy, '--execute', '--results-dir', s.results], s.io, s.deps), 3, s.err.join('\n'));
  const calls = s.calls();
  assert.equal(calls[0].role, 'preflight');
  assert.equal(calls.filter((c) => c.role === 'preflight').length, 1);
  const deny = new Set(denyOf(calls[0].args));
  const sut = calls.filter((c) => c.role === 'sut');
  assert.equal(sut.length, 9);
  for (const call of sut) assert.deepEqual(denyOf(call.args).filter((r) => !deny.has(r)), []);
  const run = JSON.parse(fs.readFileSync(path.join(s.results, 'results.json'), 'utf8'));
  assert.equal(run.preflight.cost_usd, 0.5);
  assert.equal(Number((run.spent_usd - run.cases.reduce((n, c) => n + c.sut.cost_usd + c.judge.cost_usd, 0)).toFixed(6)), 0.5);
  assert.match(fs.readFileSync(path.join(s.results, 'report.md'), 'utf8'), /^Pre-flight: .*0\.5000 US dollars/m);
});

// Wrong implementations it catches: a limit held on the cases alone (two cases at 1.25 fit in 2.50, and not after a
// pre-flight at 0.10); a pre-flight with no cost reported counted as free; a limit that skips the pre-flight, as too small
// for one case, and then lets a case start (the case guard allows a rounding error, so a hair under 1.00 is the edge).
test('batch 16: the pre-flight counts in --budget-usd, and one with no cost reported stops the run under a limit', async (t) => {
  const run = async (cost, limit = '2.50') => {
    const s = setup(t, { preflight: { cost }, sut: { cost: 1 }, judge: { cost: 0.25 } });
    await cli.main(['run', '--cases', s.copy, '--execute', '--results-dir', s.results, '--budget-usd', limit], s.io, s.deps);
    return s.calls().filter((c) => c.role === 'sut').length;
  };
  assert.equal(await run(0), 2);
  assert.equal(await run(0.1), 1);
  assert.equal(await run(null), 0);
  assert.equal(await run(0, '0.9999999999'), 0);
});

// Batch 16, fix round 1 (breaker PF14). Wrong implementation it catches: the old record removed by the pre-flight alone, so a
// start whose limit holds no pre-flight leaves an earlier start's "ok": true as its own.
test('batch 16: a limit too small for a pre-flight starts no session and leaves no earlier preflight.json', async (t) => {
  const s = setup(t);
  fs.mkdirSync(s.results, { recursive: true });
  fs.writeFileSync(path.join(s.results, 'preflight.json'), '{"ok":true,"rows":[]}');
  await cli.main(['run', '--cases', s.copy, '--execute', '--results-dir', s.results, '--budget-usd', '0.5'], s.io, s.deps);
  assert.equal(s.calls().length, 0);
  assert.equal(fs.existsSync(path.join(s.results, 'preflight.json')), false);
});

// Wrong implementation it catches: a plan that leaves out a session the run starts and pays for.
test('batch 16: the dry run names the pre-flight and starts none', async (t) => {
  const s = setup(t);
  assert.equal(await cli.main(['run', '--cases', s.copy], s.io, s.deps), 4);
  assert.match(s.out.join('\n'), /^pre-flight: one sealed session .*exit 1/m);
  assert.equal(s.calls().length, 0);
});
