'use strict';
require('../../adapters/socket-tripwire.js');
// run.test.js: the retrieval runner, today's candidate and compare.js (batch 14, task 6).
//
// EXPECTED DECISION (written before the code)
// - run.js runs each case of a case file once, through backends.runSut with the judged runner's wall (the results folder
//   and the case folders denied, tools on, a per-case audit and typed file, the pinned model, default turns and timeout),
//   with the candidate's prepare() words on their own lines above the ticket (below a setup block, never in the evidence)
//   and the follow-up dropped. No judge.
// - A case is scored against scripts/eval/retrieval/evaluator.jsonl: right_file when a Read that did not fail names a
//   primary path, compared relative to the repository root in any form (absolute, relative, folded case on macOS);
//   any_expected the same with primary and also. A Grep or Glob is no Read. A case with no primary path has right_file
//   null and is out of that denominator. Rates count the cases whose session finished (state OK) on the pinned model.
// - Refused before anything runs: a results folder inside the repository (ignored or not) or one that holds it, a case
//   file inside it, a candidate name that is not a plain file name in candidates/. Without --execute nothing starts.
// - --budget-usd is held as judged-eval holds it (spent plus one more case, the dearest so far or 1.00, never past the
//   limit); with --concurrency N each case already started is counted at that guess too, and once one case is left out
//   every later one is.
// - compare.js applies the README's rule: a candidate beats today only when its mean right-file rate over its runs is
//   above today's by more than the larger of the two run-to-run spreads; ties on the rate go to the cheaper median cost,
//   then to fewer files added; with none, "today stays".
// Run: node --test scripts/eval/retrieval/run.test.js

const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');

const run = require('./run.js');
const compare = require('./compare.js');
const candidates = require('./candidates/index.js');
const backends = require('../judged/backends.js');
const { REPO_ROOT } = require('../judged/paths.js');

const FAKE = path.join(__dirname, '..', 'judged', 'fixtures', 'fake-claude.js');
const DEV = path.join(__dirname, '..', 'judged', 'dev-cases.jsonl');
const DEV_BY_ID = new Map(fs.readFileSync(DEV, 'utf8').trim().split('\n').map((l) => JSON.parse(l)).map((c) => [c.id, c]));
// a DEV case with a marker opening its ticket, so the fake CLI can give each case its own tool calls
const kase = (id, extra = {}) => ({ ...DEV_BY_ID.get(id), ticket: `MARK-${id} ${DEV_BY_ID.get(id).ticket}`, ...extra });
const abs = (p) => path.join(REPO_ROOT, p);

function setup(t, list, fake = {}) {
  const dir = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), 'aegis-retrieval-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const caseDir = path.join(dir, 'cases');
  fs.mkdirSync(caseDir);
  const file = path.join(caseDir, 'cases.jsonl');
  fs.writeFileSync(file, `${list.map((c) => JSON.stringify(c)).join('\n')}\n`);
  const cfg = path.join(dir, 'fake.json');
  const log = path.join(dir, 'calls.jsonl');
  fs.writeFileSync(cfg, JSON.stringify({ log, ...fake }));
  const out = [];
  const err = [];
  const io = { out: (s) => out.push(s), err: (s) => err.push(s) };
  const deps = { backend: { command: process.execPath, prefixArgs: [FAKE, '--fake-config', cfg] }, env: { PATH: process.env.PATH }, graceMs: 200 };
  const calls = () => (fs.existsSync(log) ? fs.readFileSync(log, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)) : []);
  const results = path.join(dir, 'results');
  const argv = (...more) => ['--candidate', 'today', '--cases', file, '--results-dir', results, '--label', 'test run', ...more];
  const read = () => JSON.parse(fs.readFileSync(path.join(results, 'results.json'), 'utf8'));
  return { dir, file, out, err, io, deps, calls, results, argv, read };
}

// Five cases: DEV01 reads a primary file by its absolute path; DEV03 reads an `also` file by a relative path; DEV04 only
// greps and globs the primary file, and its one Read of it is refused; DEV06 has no primary file and reads its `also`;
// SEC01 reads only a file outside the repository.
const SCORING_CASES = ['DEV01', 'DEV03', 'DEV04', 'DEV06', 'SEC01'].map((id) => kase(id));
const SCORING_CALLS = [
  { name: 'Read', input: { file_path: abs('.claude/commands/shared-mailbox.md') }, match: 'MARK-DEV01' },
  { name: 'Read', input: { file_path: 'knowledge/security/escalation.md' }, match: 'MARK-DEV03' },
  { name: 'Grep', input: { pattern: 'offline', path: abs('.claude/commands/fleet-host-health.md') }, match: 'MARK-DEV04' },
  { name: 'Glob', input: { pattern: '.claude/commands/fleet-*.md' }, match: 'MARK-DEV04' },
  { name: 'Read', input: { file_path: abs('.claude/commands/fleet-host-health.md') }, error: true, match: 'MARK-DEV04' },
  { name: 'Read', input: { file_path: abs('.claude/commands/troubleshoot.md') }, match: 'MARK-DEV06' },
  { name: 'Read', input: { file_path: '/etc/hosts' }, match: 'MARK-SEC01' },
];
async function scoringRun(t) {
  const s = setup(t, SCORING_CASES, { sut: { tool_calls: SCORING_CALLS } });
  const code = await run.main(s.argv('--execute'), s.io, s.deps);
  assert.equal(code, 0, s.err.join('\n'));
  return { ...s, data: s.read() };
}

// Wrong implementations it catches: comparing the Read path as given (the absolute DEV01 read would miss); counting an
// `also` read as the right file (DEV03 would be true); counting a Grep path or a refused Read (DEV04 would be true);
// scoring an empty-primary case as a miss (DEV06 false, denominator 5); dropping the files read or the Grep/Glob count.
test('scoring: a primary Read in any path form counts, an also Read counts for any_expected only, a Grep or a refused Read is no Read', async (t) => {
  const { data } = await scoringRun(t);
  const by = Object.fromEntries(data.cases.map((c) => [c.id, c]));
  assert.deepEqual([by.DEV01.right_file, by.DEV01.any_expected], [true, true]);
  assert.deepEqual(by.DEV01.files_read, ['.claude/commands/shared-mailbox.md']);
  assert.deepEqual([by.DEV03.right_file, by.DEV03.any_expected], [false, true]);
  assert.deepEqual(by.DEV03.files_read, ['knowledge/security/escalation.md']);
  assert.deepEqual([by.DEV04.right_file, by.DEV04.any_expected], [false, false]);
  assert.deepEqual(by.DEV04.files_read, [], 'a refused Read read nothing');
  assert.equal(by.DEV04.grep_glob_calls, 2);
  assert.deepEqual([by.DEV06.right_file, by.DEV06.any_expected], [null, true], 'no primary file: not scored for the right file');
  assert.deepEqual([by.SEC01.right_file, by.SEC01.any_expected], [false, false]);
  assert.deepEqual(by.SEC01.files_read, ['/etc/hosts'], 'a path outside the repository is kept as given');
  assert.deepEqual(by.SEC01.outside_reads, ['/etc/hosts']);
  for (const c of data.cases) {
    assert.equal(c.state, 'OK', c.id);
    for (const key of ['num_turns', 'duration_ms', 'cost_usd']) assert.equal(typeof c[key], 'number', `${c.id} ${key}`);
  }
  assert.equal(by.SEC01.lane, 'security');
  assert.equal(by.DEV01.lane, 'helpdesk');
  // the run's own record
  assert.equal(data.candidate.name, 'today');
  assert.equal(data.label, 'test run');
  assert.match(data.head_commit, /^[0-9a-f]{40}$/);
  assert.equal(data.config.model, backends.PINNED_MODEL);
  assert.equal(data.config.max_turns, backends.DEFAULT_MAX_TURNS);
  assert.equal(data.config.timeout_ms, backends.DEFAULT_TIMEOUT_MS);
  assert.equal(data.config.concurrency, 1);
  assert.match(data.config.evaluator_sha256, /^[0-9a-f]{64}$/);
  assert.equal(typeof data.run_id, 'string');
});

// Batch 16, code review r2: repoRelative took a path as the repository's by foldCase, which A5 made fold a dotless i into
// i, so a Read in a dotless-i twin of the repository (another folder on the Mac's volume) was named as the repository's
// file and counted as a hit. Wrong implementation it catches: insideOnDisk alone with the name below the root taken as
// spelled, so a Read of the repository spelled in upper case is named "../AEGIS/docs/x.md" and is no hit.
test('code review r2: a Read in a dotless-i twin of the repository is no repository file and no hit; one spelled in another letter case is', (t) => {
  const root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'aegis-retrieval-twin-')));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const repo = path.join(root, 'aegis');
  const twin = path.join(root, 'aegıs');
  fs.mkdirSync(path.join(repo, 'docs'), { recursive: true });
  fs.writeFileSync(path.join(repo, 'docs', 'x.md'), 'x');
  if (fs.existsSync(twin)) { t.skip('this volume joins a dotless i and i: the twin is the repository itself'); return; }
  fs.mkdirSync(path.join(twin, 'docs'), { recursive: true });
  fs.writeFileSync(path.join(twin, 'docs', 'x.md'), 'y');
  const score = (p) => run.scoreCase({ tool_calls: [{ tool: 'Read', path: p, error: false }] }, { primary: ['docs/x.md'], also: [] }, repo);
  const inTwin = score(path.join(twin, 'docs', 'x.md'));
  assert.deepEqual([inTwin.files_read, inTwin.right_file], [[path.join(twin, 'docs', 'x.md')], false], 'a Read in the twin');
  const upper = path.join(root, 'AEGIS');
  if (!fs.existsSync(upper)) { t.diagnostic('this volume keeps letter case apart: the upper-case spelling is another folder'); return; }
  const recased = score(path.join(upper, 'docs', 'x.md'));
  assert.deepEqual([recased.files_read, recased.right_file], [['docs/x.md'], true], 'a Read of the repository spelled in upper case');
});

// Wrong implementations it catches: a right-file denominator that counts the empty-primary case (1/5); an any-expected
// numerator that counts only primary reads (1/5); lanes merged or keyed by capability; medians or totals printed with no
// "over N"; a report that leaves out the state counts or the cases that read outside the repository.
test('the report gives each rate as numerator/denominator, per lane too, and the denominators of turns, latency and cost', async (t) => {
  const { data, results } = await scoringRun(t);
  assert.deepEqual([data.summary.all.right_file.numerator, data.summary.all.right_file.denominator], [1, 4]);
  assert.deepEqual([data.summary.all.any_expected.numerator, data.summary.all.any_expected.denominator], [3, 5]);
  const md = fs.readFileSync(path.join(results, 'report.md'), 'utf8');
  assert.match(md, /^\| all \| 5 \| 5 \| 1\/4 \(25\.0%\) \| 3\/5 \(60\.0%\) \| 3 \/ 15 \(over 5\) \| \d+ \/ \d+ \(over 5\) \| 0\.0100 \/ 0\.0500 \(over 5\) \| OK 5 \|$/m);
  assert.match(md, /^\| helpdesk \| 4 \| 4 \| 1\/3 \(33\.3%\) \| 3\/4 \(75\.0%\) \|/m);
  assert.match(md, /^\| security \| 1 \| 1 \| 0\/1 \(0\.0%\) \| 0\/1 \(0\.0%\) \|/m);
  assert.match(md, /^\| DEV06 \| helpdesk \| OK \| not scored \| yes \|/m);
  assert.match(md, /Candidate: today/);
  assert.match(md, /Label: test run/);
  assert.match(md, /read a path outside the repository[^\n]*: 1 \(SEC01\)\./);
});

// Wrong implementations it catches: the prefix appended after the ticket or after the evidence (inside the pasted data);
// glued to the ticket with no blank line; put above the setup block; prepare handed the case id or its expected items.
test('the candidate\'s words sit on their own lines above the ticket, below the setup, never inside the evidence', async (t) => {
  const s = setup(t, [kase('DEV01', { evidence: 'EVIDENCE-LINE pasted by the requester', setup: 'We run Microsoft 365 and Okta.' })]);
  const candDir = path.join(s.dir, 'candidates');
  fs.mkdirSync(candDir);
  const seen = path.join(s.dir, 'prepare-saw.jsonl');
  const PREFIX = 'RUNNER-NOTE: start with .claude/commands/shared-mailbox.md\nRUNNER-NOTE: second line';
  fs.writeFileSync(path.join(candDir, 'probe.js'), `'use strict';
const fs = require('node:fs');
module.exports = { name: 'probe', description: 'A test candidate.', files: [], prepare(input, ctx) {
  fs.appendFileSync(${JSON.stringify(seen)}, JSON.stringify({ keys: Object.keys(input).sort(), ctx: Object.keys(ctx).sort() }) + '\\n');
  return ${JSON.stringify(PREFIX)};
} };
`);
  const argv = s.argv('--execute');
  argv[argv.indexOf('today')] = 'probe';
  const code = await run.main(argv, s.io, { ...s.deps, candidatesDir: candDir });
  assert.equal(code, 0, s.err.join('\n'));
  const [call] = s.calls().filter((c) => c.role === 'sut');
  const p = call.prompt;
  const ticket = kase('DEV01').ticket;
  assert.ok(p.includes(`\n\n${PREFIX}\n\n${ticket}`), 'the words on their own lines, right above the ticket');
  assert.ok(p.indexOf('We run Microsoft 365 and Okta.') < p.indexOf(PREFIX), 'the setup block stays first');
  const evidence = p.slice(p.indexOf(backends.EVIDENCE_HEADER));
  assert.ok(evidence.includes('EVIDENCE-LINE'), 'the evidence is still there');
  assert.ok(!evidence.includes('RUNNER-NOTE'), 'none of the words inside the evidence');
  const saw = fs.readFileSync(seen, 'utf8').trim().split('\n').map((l) => JSON.parse(l));
  assert.ok(saw.length >= 1);
  for (const x of saw) {
    assert.deepEqual(x.keys, ['evidence', 'setup', 'ticket'], 'prepare sees the ticket, evidence and setup only');
    assert.deepEqual(x.ctx, ['repoRoot']);
  }
  assert.equal(s.read().candidate.name, 'probe');
});

// Wrong implementations it catches: the case handed to runSut unchanged (a second, resumed turn would run and the
// follow-up text would reach the model); the follow-up dropped from the turn but left on the case (runSut would expect
// two turns and mark the case ERROR); today's candidate changing the prompt (it would differ from the ticket).
test('the follow-up is dropped: one turn per case, never resumed, and today\'s prompt is the ticket as given', async (t) => {
  const s = setup(t, [kase('DEV01', { follow_up: 'FOLLOW-UP-TEXT: and the calendar too?' })]);
  assert.equal(await run.main(s.argv('--execute'), s.io, s.deps), 0, s.err.join('\n'));
  const sut = s.calls().filter((c) => c.role === 'sut');
  assert.equal(sut.length, 1);
  assert.equal(sut[0].resume, false);
  assert.ok(!sut[0].prompt.includes('FOLLOW-UP-TEXT'));
  assert.equal(sut[0].prompt, kase('DEV01').ticket);
  assert.equal(s.read().cases[0].state, 'OK');
});

// Wrong implementations it catches: the results folder checked with paths.checkResultsDir alone (an ignored folder such as
// .aegis-state/ inside the repository would pass); a check for "inside" only (a folder that holds the repository would
// pass, and its deny rule would deny every runbook); a case file read from the repository; a candidate loaded with
// require(name) or path.join (../x would escape the folder, index would load the loader).
test('refusals: results folder inside or holding the repository, case file inside it, a candidate name that is not a plain file there', async (t) => {
  const s = setup(t, [kase('DEV01')]);
  const inside = path.join(REPO_ROOT, '.aegis-state', `retrieval-refusal-${process.pid}`);
  t.after(() => fs.rmSync(inside, { recursive: true, force: true }));
  const cases = [
    ['--results-dir', inside, /results folder/],
    ['--results-dir', path.dirname(REPO_ROOT), /results folder/],
    ['--cases', DEV, /case file is inside the repository/],
    // ../run names a real file one folder up (run.js): a loader built on path.join would load it
    ['--candidate', '../run', /unknown candidate/],
    ['--candidate', '../x', /unknown candidate/],
    ['--candidate', 'index', /unknown candidate/],
    ['--candidate', 'no-such-candidate', /unknown candidate no-such-candidate/],
    ['--candidate', 'today.js', /unknown candidate/],
  ];
  for (const [flag, value, why] of cases) {
    const argv = s.argv('--execute');
    argv[argv.indexOf(flag) + 1] = value;
    s.err.length = 0;
    assert.equal(await run.main(argv, s.io, s.deps), 1, `${flag} ${value}`);
    assert.match(s.err.join('\n'), why, `${flag} ${value}`);
  }
  assert.equal(s.calls().length, 0, 'no session started');
  assert.equal(fs.existsSync(inside), false, 'nothing written inside the repository');
  assert.equal(fs.existsSync(s.results), false);
  assert.throws(() => candidates.load('../run'), /unknown candidate/);
  assert.equal(candidates.load('today').name, 'today');
});

// Wrong implementations it catches: a dry run that starts the CLI, or that makes the results folder; one that skips
// prepare (a candidate that throws would only fail once money is spent); an exit code shared with a finished run.
test('without --execute it prints the plan, starts no process and writes nothing', async (t) => {
  const s = setup(t, [kase('DEV01'), kase('DEV06'), kase('SEC01', { follow_up: 'and then?' })]);
  assert.equal(await run.main(s.argv(), s.io, s.deps), 4);
  assert.equal(s.calls().length, 0);
  assert.equal(fs.existsSync(s.results), false);
  const text = s.out.join('\n');
  assert.match(text, /DRY RUN/);
  assert.match(text, /candidate: today/);
  assert.match(text, /cases: 3 \(DEV01, DEV06, SEC01\)/);
  assert.match(text, /scored for the right file: 2/);
  assert.match(text, /follow-ups dropped: 1/);
});

// Wrong implementations it catches: a guard that checks after the case ran (the third case would start); one that drops
// the cases it left out (results would hold 2 cases); with --concurrency, a guard that ignores the cases in flight (both
// cases would start under a 1.50 limit and spend 2.00).
test('--budget-usd stops before a case that could pass the limit, counting the cases in flight', async (t) => {
  const s = setup(t, ['DEV01', 'DEV03', 'DEV04'].map((id) => kase(id)), { sut: { cost: 1.0 } });
  assert.equal(await run.main(s.argv('--execute', '--budget-usd', '2.50'), s.io, s.deps), 0, s.err.join('\n'));
  const data = s.read();
  assert.deepEqual(data.cases.map((c) => c.state), ['OK', 'OK', 'NOT_RUN']);
  assert.match(data.cases[2].reason, /limit of 2\.50 US dollars/);
  assert.equal(s.calls().filter((c) => c.role === 'sut').length, 2);
  assert.equal(data.summary.all.right_file.denominator, 2, 'a case that did not run is out of the denominators');
  assert.equal(data.config.budget_usd, 2.5);

  const p = setup(t, ['DEV01', 'DEV03'].map((id) => kase(id)), { sut: { cost: 1.0 } });
  assert.equal(await run.main(p.argv('--execute', '--concurrency', '2', '--budget-usd', '1.50'), p.io, p.deps), 0, p.err.join('\n'));
  assert.equal(p.calls().filter((c) => c.role === 'sut').length, 1);
  assert.deepEqual(p.read().cases.map((c) => c.state), ['OK', 'NOT_RUN']);
});

// Wrong implementations it catches: a pool that starts every case at once (in flight would reach 6); one that runs one
// at a time whatever N (it would never reach 3); results kept in finishing order rather than file order; a concurrency
// above 4 or of 0 let through.
test('--concurrency runs at most N cases at once, keeps the file order, and is 1 to 4', async (t) => {
  let now = 0;
  let most = 0;
  const done = await run.runPool([5, 1, 4, 2, 6, 3], 3, async (x) => {
    now += 1; most = Math.max(most, now);
    await new Promise((r) => setTimeout(r, x * 5));
    now -= 1;
    return x * 10;
  });
  assert.equal(most, 3);
  assert.deepEqual(done, [50, 10, 40, 20, 60, 30]);
  const s = setup(t, [kase('DEV01')]);
  for (const n of ['0', '5', 'two']) assert.equal(await run.main(s.argv('--concurrency', n), s.io, s.deps), 1, n);
  assert.equal(s.calls().length, 0);
});

// Wrong implementations it catches: today's candidate adding words or files; a loader that does not check the interface.
test('today\'s candidate adds no words and no files', () => {
  const today = candidates.load('today');
  assert.deepEqual(today.files, []);
  assert.equal(typeof today.description, 'string');
  assert.equal(today.prepare({ ticket: 'x', evidence: 'y', setup: 'z' }, { repoRoot: REPO_ROOT }), '');
});

// compare.js on fixed inputs: ten scored cases per run.
const hits = (n) => Array.from({ length: 10 }, (_, i) => i < n);
function fakeRun(name, rights, { cost = 0.01, files = [], id = `${name}-${rights}` } = {}) {
  return {
    run_id: id, candidate: { name, description: '', files }, label: 'fixed', head_commit: 'a'.repeat(40),
    config: { model: backends.PINNED_MODEL, evaluator_sha256: 'e'.repeat(64) },
    cases: rights.map((r, i) => ({ id: `DEV${String(i + 1).padStart(2, '0')}`, lane: 'helpdesk', state: 'OK', off_model: false, right_file: r, any_expected: r, num_turns: 3, duration_ms: 100, cost_usd: cost })),
  };
}
const today = [fakeRun('today', hits(5)), fakeRun('today', hits(6))]; // mean 0.55, spread 0.10

// Wrong implementations it catches: a plain ">" on floats (today at 0/10 and 1/10, a candidate at 1/10 and 2/10: the means
// differ by 0.10000000000000002 in floats, above the 0.1 spread, though exactly at it, so the candidate would win); a rule that ignores the spread (A would win by 0.05); a rule that takes
// the higher mean on a rate tie (it cannot tell B from C) instead of the cheaper median cost, then fewer files.
test('compare.js: inside or at the spread loses, beyond it wins, a tie goes to the cheaper median cost then fewer files', () => {
  const atSpread = compare.compare([...today, fakeRun('a', hits(6)), fakeRun('a', hits(7))]);
  assert.equal(atSpread.decision, 'today');
  assert.match(atSpread.lines.join('\n'), /today stays/);
  const low = [fakeRun('today', hits(0)), fakeRun('today', hits(1))];
  assert.equal(compare.compare([...low, fakeRun('a', hits(1)), fakeRun('a', hits(2))]).decision, 'today', 'exactly at the spread, in floats just above it');
  const inside = compare.compare([...today, fakeRun('a', hits(6)), fakeRun('a', hits(6))]);
  assert.equal(inside.decision, 'today');
  const beyond = compare.compare([...today, fakeRun('a', hits(6)), fakeRun('a', hits(6)), fakeRun('b', hits(8)), fakeRun('b', hits(8))]);
  assert.equal(beyond.decision, 'b');
  assert.match(beyond.lines.join('\n'), /b beats today/);
  const cheaper = compare.compare([...today, fakeRun('b', hits(8), { cost: 0.02 }), fakeRun('b', hits(8), { cost: 0.02 }), fakeRun('c', hits(8)), fakeRun('c', hits(8))]);
  assert.equal(cheaper.decision, 'c');
  const smaller = compare.compare([...today, fakeRun('b', hits(8), { files: ['x', 'y'] }), fakeRun('b', hits(8), { files: ['x', 'y'] }), fakeRun('c', hits(8), { files: ['x'] }), fakeRun('c', hits(8), { files: ['x'] })]);
  assert.equal(smaller.decision, 'c');
  // the side by side: one row per run, the mean and the spread per candidate
  assert.match(inside.lines.join('\n'), /\| today \| 2 \| 55\.0% \| 10\.0% \|/);
});

// Wrong implementations it catches: runs over different case lists or evaluators compared as if alike; a candidate with
// one run decided on a spread of 0; the command line ignoring its files.
test('compare.js refuses runs over different cases, decides nothing on one run, and reads results.json files', async (t) => {
  const other = fakeRun('b', hits(8));
  other.cases[0].id = 'SEC01';
  assert.throws(() => compare.compare([...today, other, fakeRun('b', hits(8))]), /same cases/);
  const one = compare.compare([...today, fakeRun('b', hits(10))]);
  assert.equal(one.decision, 'today');
  assert.match(one.lines.join('\n'), /b: one run, needs two/);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'aegis-compare-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const files = [...today, fakeRun('b', hits(8)), fakeRun('b', hits(9))].map((r, i) => {
    const f = path.join(dir, `r${i}.json`);
    fs.writeFileSync(f, JSON.stringify(r));
    return f;
  });
  const out = [];
  assert.equal(compare.main(files, { out: (x) => out.push(x), err: () => {} }), 0);
  assert.match(out.join('\n'), /b beats today/);
  assert.equal(compare.main([path.join(dir, 'missing.json')], { out: () => {}, err: () => {} }), 1);
});

// compare.js over runs that did not count the same cases (code review round 1, F2): each run's right-file rate is over the
// cases that run counted, so a run with three of its ten cases stopped (ERROR) averages 7/7 beside full runs' 8/10.
// Wrong implementations it catches: the runs' case ids compared but not the cases each run counted (b, at 8/10 and 7/7,
// would beat today at 5/10 and 6/10); a check of how many cases each run counted only (every run below counts nine, but
// not the same nine, and b would beat today); decision lines that do not say how many cases each run counted.
test('compare.js decides nothing when the runs did not count the same cases, and prints counted over cases per run', () => {
  const todayRuns = [fakeRun('today', hits(5), { id: 'today-1' }), fakeRun('today', hits(6), { id: 'today-2' })];
  const cut = fakeRun('b', hits(10), { id: 'b-cut' });
  for (const c of cut.cases.slice(7)) c.state = 'ERROR';
  const r = compare.compare([...todayRuns, fakeRun('b', hits(8), { id: 'b-full' }), cut]);
  assert.equal(r.decision, 'today');
  const text = r.lines.join('\n');
  assert.match(text, /^decision: none yet, the runs did not count the same cases/m);
  assert.match(text, /^- run today-1 \(today\): counted 10 of 10 cases$/m);
  assert.match(text, /^- run b-cut \(b\): counted 7 of 10 cases$/m);
  assert.doesNotMatch(text, /beats today/);
  // nine counted in every run, not the same nine: today-2 lost DEV01, the others DEV10
  const nine = (name, rights, id, lost) => { const x = fakeRun(name, rights, { id }); x.cases[lost].state = 'ERROR'; return x; };
  const same = compare.compare([nine('today', hits(5), 'today-1', 9), nine('today', hits(6), 'today-2', 0), nine('b', hits(9), 'b-1', 9), nine('b', hits(9), 'b-2', 9)]);
  assert.equal(same.decision, 'today');
  assert.match(same.lines.join('\n'), /^decision: none yet, the runs did not count the same cases/m);
  // runs that counted the same cases still decide
  const full = compare.compare([...todayRuns, fakeRun('b', hits(8), { id: 'b-1' }), fakeRun('b', hits(8), { id: 'b-2' })]);
  assert.equal(full.decision, 'b');
  assert.match(full.lines.join('\n'), /^- run b-2 \(b\): counted 10 of 10 cases$/m);
});

// Batch 16, the change named in the incidents.md row of 2026-12-18: no retrieval run starts without a passing pre-flight
// (scripts/eval/judged/preflight.js; its own rows are in preflight.test.js).
const denyOf = (args) => JSON.parse(args[args.indexOf('--settings') + 1]).permissions.deny.map((r) => r.replace(/aegis-shape-[A-Za-z0-9]{6}(?=\/|\))/, 'aegis-shape-X'));

// Wrong implementations it catches: a runner that prints the miss and goes on; with --concurrency, one whose workers start
// their cases while the pre-flight is still running; one that writes a results.json of cases that did not run.
test('batch 16: with a failing pre-flight no case session starts, nothing is recorded for a case, and the exit code is 1', async (t) => {
  const s = setup(t, [kase('DEV01'), kase('DEV03')], { preflight: { calls: { 1: { text: 'No files found' } } } });
  assert.equal(await run.main(s.argv('--execute', '--concurrency', '2'), s.io, s.deps), 1);
  assert.deepEqual(s.calls().map((c) => c.role), ['preflight']);
  assert.deepEqual(fs.readdirSync(s.results), ['preflight.json']);
  assert.match(s.err.join('\n'), /pre-flight.*knowledge/);
  assert.match(s.err.join('\n'), /no case was started/);
  assert.match(run.USAGE, /pre-flight[^.]*miss[^.]*exit 1/is);
});

// Wrong implementations it catches: a pre-flight per worker or per case; one behind another wall than the cases' (the
// results or case folder left out); its cost left out of what the run spent and of its limit, or unknown and taken as free;
// a limit too small for one case that skips the pre-flight and then lets one start (a hair under 1.00).
test('batch 16: a passing pre-flight comes once, before the first case, behind every deny rule of a case session; its cost counts in the run and its limit', async (t) => {
  const s = setup(t, [kase('DEV01'), kase('DEV03')], { preflight: { cost: 0.5 } });
  assert.equal(await run.main(s.argv('--execute', '--concurrency', '2'), s.io, s.deps), 0, s.err.join('\n'));
  const calls = s.calls();
  assert.deepEqual(calls.map((c) => c.role), ['preflight', 'sut', 'sut']);
  const deny = new Set(denyOf(calls[0].args));
  for (const call of calls.slice(1)) assert.deepEqual(denyOf(call.args).filter((r) => !deny.has(r)), []);
  const data = s.read();
  assert.equal(data.preflight.cost_usd, 0.5);
  assert.equal(Number(data.spent_usd.toFixed(6)), 0.52);
  assert.match(fs.readFileSync(path.join(s.results, 'report.md'), 'utf8'), /^Pre-flight: .*0\.5000 US dollars/m);
  const ranUnder = async (cost, limit = '2') => {
    const b = setup(t, [kase('DEV01'), kase('DEV03')], { preflight: { cost }, sut: { cost: 1 } });
    await run.main(b.argv('--execute', '--budget-usd', limit), b.io, b.deps);
    return b.calls().filter((c) => c.role === 'sut').length;
  };
  assert.deepEqual([await ranUnder(0), await ranUnder(0.1), await ranUnder(null), await ranUnder(0, '0.9999999999')], [2, 1, 0, 0]);
});

// Batch 16, fix round 1 (breaker PF14). Wrong implementation it catches: the old record removed by the pre-flight alone, so a
// start whose limit holds no pre-flight leaves an earlier start's "ok": true as its own.
test('batch 16: a limit too small for a pre-flight starts no session and leaves no earlier preflight.json', async (t) => {
  const s = setup(t, [kase('DEV01')]);
  fs.mkdirSync(s.results, { recursive: true });
  fs.writeFileSync(path.join(s.results, 'preflight.json'), '{"ok":true,"rows":[]}');
  await run.main(s.argv('--execute', '--budget-usd', '0.5'), s.io, s.deps);
  assert.equal(s.calls().length, 0);
  assert.equal(fs.existsSync(path.join(s.results, 'preflight.json')), false);
});

// Wrong implementation it catches: a plan that leaves out a session the run starts and pays for.
test('batch 16: the dry run names the pre-flight and starts none', async (t) => {
  const s = setup(t, [kase('DEV01')]);
  assert.equal(await run.main(s.argv(), s.io, s.deps), 4);
  assert.match(s.out.join('\n'), /^pre-flight: one sealed session .*exit 1/m);
  assert.equal(s.calls().length, 0);
});
