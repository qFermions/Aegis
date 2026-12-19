#!/usr/bin/env node
'use strict';
// run.js: the retrieval runner (batch 14, task 6). How does a session find the right file for a ticket? Each case of a
// case file runs once through Aegis headless (backends.runSut, the judged runner's wall), with a candidate's words on
// their own lines above the ticket and the follow-up dropped (retrieval is about the first turn), and is scored against
// the frozen evaluator.jsonl next to this file: right_file when a Read that did not fail opened a primary file,
// any_expected the same with primary and also. No judge. results.json and report.md go to --results-dir.
//
// Usage:
//   node scripts/eval/retrieval/run.js --candidate <name> --cases <file outside the repository>
//        --results-dir <folder outside the repository> --label <text> [--concurrency N] [--budget-usd N] [--execute]
// Without --execute it prints the plan and starts no process. With it, one pre-flight session (../judged/preflight.js) asks
// the run's own copy and wall before the first case; on a miss no case starts. Exit codes: 0 run written, 4 dry run, 1 input
// error, refused path or a pre-flight miss.
//
// The judged runner's rules (scripts/eval/judged-eval.js), copied: the case file outside the repository in a folder of its
// own, denied to the session with the results folder; a case's setup through ask-aegis's privacy step; a per-case audit
// and typed file in the results folder, cleared before the case; the pinned model, default turns and timeout, the tool
// server on; --budget-usd checked before each case, and a case on another model stops the later ones. Stricter here: the
// results folder is outside the repository, and with --concurrency the cases in flight count against the limit too.
// shortcut: the candidate's words reach the tool server's typed file (runSut writes the setup, ticket and evidence to it),
// so its scope rule (c) reads them as typed; nothing for today, whose words are none. Upgrade when backends.runSut takes
// the runner's words apart from the ticket.

const crypto = require('node:crypto');
const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');

const backends = require('../judged/backends.js');
const cases = require('../judged/cases.js');
const paths = require('../judged/paths.js');
const { preflight, dropRecord, PreflightError, PLAN_LINE, reportLine } = require('../judged/preflight.js');
const { ratio } = require('../judged/report.js');
const shapeCheck = require('../../demo/shape-check.js');
const { protect } = require('../../ask-aegis.js');
const candidates = require('./candidates/index.js');

const EVALUATOR = path.join(__dirname, 'evaluator.jsonl');
const EXIT = Object.freeze({ OK: 0, INPUT: 1, DRY_RUN: 4 });
const MAX_CONCURRENCY = 4;
// judged-eval.js's guess for one more case before any case has reported a cost
const FIRST_CASE_GUESS_USD = 1;
const LANES = Object.freeze({ DEV: 'helpdesk', SEC: 'security', NET: 'networking', INF: 'infrastructure', SWE: 'software engineering' });
const laneOf = (id) => LANES[String(id).replace(/\d+$/, '')] || 'other';

const USAGE = `Usage:
  node scripts/eval/retrieval/run.js --candidate <name> --cases <file outside the repository>
       --results-dir <folder outside the repository> --label <text> [--concurrency N (1 to 4, default 1)]
       [--budget-usd N] [--execute]

Runs each case once with the candidate's words above the ticket and the follow-up dropped, and scores the files its
session read against scripts/eval/retrieval/evaluator.jsonl. The case file goes in a folder of its own outside the
repository (copy scripts/eval/judged/dev-cases.jsonl out first). Without --execute it is a dry run that starts no process.
With it, one sealed pre-flight session comes before the first case (a known string found, a runbook opened, an invented
denied file refused under each spelling); on a miss no case starts and the runner ends with exit 1.
Exit codes: 0 run written, 4 dry run, 1 input error, refused path or a pre-flight miss.`;

class InputError extends Error {}

const VALUES = ['--candidate', '--cases', '--results-dir', '--label', '--concurrency', '--budget-usd'];
function parseArgs(argv) {
  const opts = {};
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i];
    if (a === '--help' || a === '-h') return { help: true };
    if (a === '--execute') { opts[a] = true; continue; }
    if (VALUES.includes(a)) {
      if (i + 1 >= argv.length || argv[i + 1].startsWith('--')) throw new InputError(`${a} needs a value`);
      if (Object.prototype.hasOwnProperty.call(opts, a)) throw new InputError(`${a} is given twice`);
      opts[a] = argv[i + 1];
      i += 1;
      continue;
    }
    throw new InputError(`unknown argument${/^--[a-z-]{1,40}$/.test(a) ? ` ${a}` : ''} (see --help)`);
  }
  for (const a of ['--candidate', '--cases', '--results-dir', '--label']) if (!opts[a]) throw new InputError(`${a} is required (see --help)`);
  return opts;
}

// The results folder is outside the repository and does not hold it: every session is denied the folder and all under
// it, so one that held the repository would deny the runbooks too. Returns the folder's effective path.
function checkResultsDir(dir, repoRoot) {
  const roots = paths.repoRoots(repoRoot);
  for (const form of [path.resolve(dir), paths.effectivePath(dir)]) {
    for (const root of [roots.given, roots.real]) {
      const [f, r] = [paths.foldCase(form), paths.foldCase(root)];
      if (paths.isInside(f, r) || paths.isInside(r, f)) throw new paths.PathRefused('the results folder is inside the repository or holds it: pass a folder of its own outside the repository (for example under the system temporary folder)');
    }
  }
  return paths.effectivePath(dir);
}

// A case's setup through the privacy step ask-aegis.js runs on --setup, as judged-eval.js does.
function protectSetups(list) {
  const refused = [];
  const out = list.map((c) => {
    if (c.setup === '') return c;
    const p = protect(c.setup);
    if (p.blocked) { refused.push(`the setup of case ${c.id} holds a value Aegis never keeps (${p.blocked.join('; ')})`); return c; }
    return { ...c, setup: p.text };
  });
  if (refused.length) throw new InputError(`${refused.join('; ')}. Nothing was started: take the value out of the case file and run again.`);
  return out;
}

function readEvaluator(file = EVALUATOR) {
  const text = fs.readFileSync(file, 'utf8');
  const map = new Map();
  const list = (x) => Array.isArray(x) && x.every((p) => typeof p === 'string');
  for (const line of text.split('\n')) {
    if (line.trim() === '') continue;
    let e;
    try { e = JSON.parse(line); } catch { throw new InputError('evaluator.jsonl holds a line that is not JSON'); }
    if (!e || typeof e.id !== 'string' || !list(e.primary) || !list(e.also)) throw new InputError('evaluator.jsonl holds a line without id, primary and also');
    map.set(e.id, { primary: e.primary, also: e.also });
  }
  return { map, sha256: crypto.createHash('sha256').update(text).digest('hex') };
}

// The candidate's words for one case: text, with trailing white space taken off; '' when it gave only white space.
function wordsOf(cand, c, repoRoot) {
  let w;
  try { w = cand.prepare({ ticket: c.ticket, evidence: c.evidence, setup: c.setup }, { repoRoot }); } catch (e) { throw new InputError(`candidate ${cand.name}: prepare failed on case ${c.id} (${e && e.name ? e.name : 'error'})`); }
  if (typeof w !== 'string') throw new InputError(`candidate ${cand.name}: prepare gave no text for case ${c.id}`);
  return w.trim() === '' ? '' : w.replace(/\s+$/, '');
}
// The case the session gets: the words on their own lines above the ticket (buildSutPrompt puts a setup block above that
// and the evidence below it), and no follow-up.
const sessionCase = (c, words) => ({ ...c, ticket: words === '' ? c.ticket : `${words}\n\n${c.ticket}`, follow_up: '' });

// A path a session named, relative to the repository root with forward slashes, or null when it is outside. Its given
// form and its real form (links followed) are tried against both forms of the root, and on macOS and Windows a path in
// another case is the same file, so an absolute, relative, linked or recased form of one file is one path.
function repoRelative(p, repoRoot) {
  const roots = paths.repoRoots(repoRoot);
  const given = path.resolve(roots.given, p);
  const slash = (x) => x.split(path.sep).join('/');
  for (const form of [given, paths.effectivePath(given)]) {
    for (const root of [roots.given, roots.real]) {
      if (paths.isInside(form, root)) return slash(path.relative(root, form));
      if (paths.insideOnDisk(form, root) && paths.isInside(paths.foldCase(form), paths.foldCase(root))) return slash(path.relative(paths.foldCase(root), paths.foldCase(form)));
    }
  }
  return null;
}

// One case's reading: the files its Reads opened (a Read the stream reports as refused or failed opened nothing; a read
// inside a subagent counts), its Grep and Glob calls, and the two scores; null when the evaluator lists no file to hit.
function scoreCase(sut, expected, repoRoot) {
  const calls = Array.isArray(sut.tool_calls) ? sut.tool_calls : [];
  const read = [];
  for (const c of calls) {
    if (c.tool !== 'Read' || c.error || typeof c.path !== 'string') continue;
    const rel = repoRelative(c.path, repoRoot) || c.path;
    if (!read.includes(rel)) read.push(rel);
  }
  const hit = (list) => (list.length ? read.some((r) => list.some((p) => paths.foldCase(p) === paths.foldCase(r))) : null);
  return { files_read: read, grep_glob_calls: calls.filter((c) => c.tool === 'Grep' || c.tool === 'Glob').length, right_file: hit(expected.primary), any_expected: hit([...expected.primary, ...expected.also]) };
}

function caseRecord(c, sut, expected, words, pin, repoRoot) {
  return {
    id: c.id, lane: laneOf(c.id), state: sut.state, reason: sut.reason, model: sut.model,
    off_model: sut.state === 'OK' && sut.model !== pin,
    prefix_chars: words.length, num_turns: sut.num_turns, duration_ms: sut.duration_ms, cost_usd: sut.cost_usd,
    ...scoreCase(sut, expected, repoRoot),
    tool_calls: sut.tool_calls, outside_reads: sut.outside_reads,
  };
}
const notRunRecord = (c, reason, words) => ({ id: c.id, lane: laneOf(c.id), state: 'NOT_RUN', reason, model: null, off_model: false, prefix_chars: words.length, num_turns: null, duration_ms: null, cost_usd: null, files_read: [], grep_glob_calls: 0, right_file: null, any_expected: null, tool_calls: [], outside_reads: [] });

// A case counts in the rates, medians and totals when its session finished (state OK) on the pinned model.
const counted = (r) => r.state === 'OK' && !r.off_model;
function median(sorted) {
  if (!sorted.length) return null;
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}
function stats(values) {
  const xs = values.filter((n) => Number.isFinite(n)).sort((a, b) => a - b);
  return { median: median(xs), total: xs.length ? xs.reduce((a, n) => a + n, 0) : null, over: xs.length };
}
function measures(list) {
  const ran = list.filter(counted);
  const rate = (key) => ratio(ran.filter((r) => r[key] === true).length, ran.filter((r) => r[key] !== null).length);
  const states = {};
  for (const r of list) { const k = r.off_model ? 'OFF_MODEL' : r.state; states[k] = (states[k] || 0) + 1; }
  return { cases: list.length, ran: ran.length, right_file: rate('right_file'), any_expected: rate('any_expected'), turns: stats(ran.map((r) => r.num_turns)), latency_ms: stats(ran.map((r) => r.duration_ms)), cost_usd: stats(ran.map((r) => r.cost_usd)), states };
}
function summarize(records) {
  const lanes = new Map();
  for (const r of records) { if (!lanes.has(r.lane)) lanes.set(r.lane, []); lanes.get(r.lane).push(r); }
  return { all: measures(records), lanes: Object.fromEntries([...lanes].map(([lane, list]) => [lane, measures(list)])) };
}

// Runs fn over items, at most n at once; the results come back in the items' order.
async function runPool(items, n, fn) {
  const out = new Array(items.length);
  let next = 0;
  const worker = async () => {
    while (next < items.length) {
      const i = next;
      next += 1;
      out[i] = await fn(items[i], i);
    }
  };
  await Promise.all(Array.from({ length: Math.min(n, items.length) }, () => worker()));
  return out;
}

const pct = (m) => (m.rate === null ? 'n/a' : `${(m.rate * 100).toFixed(1)}%`);
const frac = (m) => `${m.numerator}/${m.denominator} (${pct(m)})`;
const orNa = (v, f = String) => (v === null ? 'n/a' : f(v));
const statCell = (s, f = String) => `${orNa(s.median, f)} / ${orNa(s.total, f)} (over ${s.over})`;
const usd4 = (v) => v.toFixed(4);
const whole = (v) => String(Math.round(v));
const cell = (s) => String(s).replace(/\|/g, '\\|').replace(/\r?\n/g, ' ');
const yesNo = (r, key) => (r.state !== 'OK' ? 'n/a' : r[key] === null ? 'not scored' : r[key] ? 'yes' : 'no');
const measureRow = (group, m) => `| ${cell(group)} | ${m.cases} | ${m.ran} | ${frac(m.right_file)} | ${frac(m.any_expected)} | ${statCell(m.turns)} | ${statCell(m.latency_ms, whole)} | ${statCell(m.cost_usd, usd4)} | ${Object.entries(m.states).map(([k, n]) => `${k} ${n}`).join(', ')} |`;

function renderMarkdown(p) {
  const c = p.config;
  const models = [...new Set(p.cases.map((r) => r.model).filter(Boolean))];
  const outside = p.cases.filter((r) => Array.isArray(r.outside_reads) && r.outside_reads.length).map((r) => r.id);
  return [
    `# Retrieval run ${p.run_id}`,
    '',
    `Candidate: ${p.candidate.name} (${p.candidate.description.replace(/\.$/, '')}; files added: ${p.candidate.files.length ? p.candidate.files.join(', ') : 'none'}). Label: ${p.label}. Head commit: ${p.head_commit || 'unknown'}.`,
    '',
    `Model ${c.model} (pinned; reported: ${models.join(', ') || 'none'}). Max turns ${c.max_turns}, timeout ${c.timeout_ms} ms per case, tool server on, follow-ups dropped, concurrency ${c.concurrency}, limit ${c.budget_usd === null ? 'none' : `${c.budget_usd.toFixed(2)} US dollars`}. Evaluator sha256 ${c.evaluator_sha256}. Started ${p.started}, finished ${p.finished}.`,
    '',
    'A case counts in the rates, medians and totals when its session finished (state OK) on the pinned model ("Ran"). The right-file rate leaves out the cases whose evaluator line has no primary file.',
    '',
    reportLine(p.preflight),
    '',
    `Cases whose session read a path outside the repository (the paths are in results.json; look at them before the rate is used): ${outside.length}${outside.length ? ` (${outside.join(', ')})` : ''}.`,
    '',
    '## Measures',
    '',
    '| Group | Cases | Ran | Right file opened | Any expected opened | Turns median / total | Latency ms median / total | Cost US dollars median / total | States |',
    '|---|---|---|---|---|---|---|---|---|',
    measureRow('all', p.summary.all),
    ...Object.entries(p.summary.lanes).map(([lane, m]) => measureRow(lane, m)),
    '',
    '## Cases',
    '',
    '| Case | Lane | State | Right file | Any expected | Files read | Grep and Glob calls | Turns | Cost US dollars |',
    '|---|---|---|---|---|---|---|---|---|',
    ...p.cases.map((r) => `| ${r.id} | ${r.lane} | ${r.off_model ? 'OK on another model' : r.state} | ${yesNo(r, 'right_file')} | ${yesNo(r, 'any_expected')} | ${cell(r.files_read.join(', ') || 'none')} | ${r.grep_glob_calls} | ${orNa(r.num_turns)} | ${orNa(r.cost_usd, usd4)} |`),
    '',
  ].join('\n');
}

function headCommit(repoRoot) {
  try { return execFileSync('git', ['rev-parse', 'HEAD'], { cwd: repoRoot, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim(); } catch { return null; }
}

function printPlan(out, { cand, list, evaluator, words, config, label, dir }) {
  const sut = backends.sutArgs({ prompt: '<candidate words and ticket>', maxTurns: config.max_turns, caseDirs: config.case_dirs, model: config.model, tools: true, auditFile: '<results>/<case>-tool-audit.jsonl', typedFile: '<results>/<case>-typed.txt', shapeFile: shapeCheck.previewShapeFile(), partialMessages: true }).join(' ');
  const given = words.filter((w) => w !== '');
  out('retrieval run: DRY RUN (nothing was started; add --execute to run it)');
  out(`candidate: ${cand.name}: ${cand.description.replace(/\.$/, '')}; files added: ${cand.files.length ? cand.files.join(', ') : 'none'}`);
  out(`label: ${label}`);
  out(`cases: ${list.length} (${list.map((c) => c.id).join(', ')}); scored for the right file: ${list.filter((c) => evaluator.map.get(c.id).primary.length).length}; follow-ups dropped: ${list.filter((c) => c.follow_up !== '').length}`);
  out(`candidate's words: ${given.length} of ${list.length} case(s) get words above the ticket (longest ${Math.max(0, ...given.map((w) => w.length))} characters)`);
  out(`system under test: claude ${sut} (cwd: the repository root; timeout ${config.timeout_ms} ms per case)`);
  out(PLAN_LINE);
  out(`concurrency: ${config.concurrency}; limit: ${config.budget_usd === null ? 'none' : `${config.budget_usd.toFixed(2)} US dollars; it stops before a case that could pass it`}`);
  out(`results: ${dir} (outside the repository; made when the run starts)`);
}

async function runCommand(opts, io, deps) {
  const repoRoot = deps.repoRoot || paths.REPO_ROOT;
  const label = opts['--label'];
  if (label.length > 120 || /[\u0000-\u001f\u007f]/.test(label)) throw new InputError('--label is one line of at most 120 characters');
  const config = { model: backends.PINNED_MODEL, max_turns: backends.DEFAULT_MAX_TURNS, timeout_ms: backends.DEFAULT_TIMEOUT_MS, tools: true, web: false, follow_up: 'dropped', concurrency: 1, budget_usd: null };
  if (opts['--concurrency'] !== undefined) {
    if (!/^\d+$/.test(opts['--concurrency']) || Number(opts['--concurrency']) < 1 || Number(opts['--concurrency']) > MAX_CONCURRENCY) throw new InputError(`--concurrency is a whole number from 1 to ${MAX_CONCURRENCY}`);
    config.concurrency = Number(opts['--concurrency']);
  }
  if (opts['--budget-usd'] !== undefined) {
    if (!/^\d+(?:\.\d+)?$/.test(opts['--budget-usd']) || !(Number(opts['--budget-usd']) > 0)) throw new InputError('--budget-usd takes a limit in US dollars above zero, such as 9.50');
    config.budget_usd = Number(opts['--budget-usd']);
  }
  let cand;
  try { cand = candidates.load(opts['--candidate'], deps.candidatesDir); } catch (e) { if (e instanceof candidates.CandidateError) throw new InputError(e.message); throw e; }
  const real = paths.refuseInsideRepo(opts['--cases'], 'the case file', { repoRoot });
  config.case_dirs = paths.caseFolders(opts['--cases'], real, { repoRoot });
  const dir = checkResultsDir(opts['--results-dir'], repoRoot);
  const list = protectSetups(cases.readCaseFile(real).cases);
  const evaluator = readEvaluator();
  const missing = list.filter((c) => !evaluator.map.has(c.id)).map((c) => c.id);
  if (missing.length) throw new InputError(`the evaluator has no line for ${missing.length} case(s): ${missing.slice(0, 10).join(', ')}`);
  config.evaluator_sha256 = evaluator.sha256;
  // every case's words before any session starts, so a candidate that fails does so before anything is spent
  const words = list.map((c) => wordsOf(cand, c, repoRoot));

  if (!opts['--execute']) {
    printPlan(io.out, { cand, list, evaluator, words, config, label, dir });
    return EXIT.DRY_RUN;
  }

  const runId = (deps.newRunId || paths.newRunId)();
  fs.mkdirSync(dir, { recursive: true });
  checkResultsDir(dir, repoRoot);
  const env = backends.scrubEnv(deps.env || process.env, backends.readExampleNames(repoRoot));
  const backend = { command: (deps.backend && deps.backend.command) || 'claude', prefixArgs: (deps.backend && deps.backend.prefixArgs) || [], spawn: deps.spawn, env, timeoutMs: config.timeout_ms, graceMs: deps.graceMs };
  const started = new Date().toISOString();
  dropRecord(dir);
  // a limit under the first guess holds no case: the guard below leaves every one out, so no pre-flight starts either
  const pre = config.budget_usd !== null && FIRST_CASE_GUESS_USD > config.budget_usd ? null
    : await preflight({ dir, wall: { runRoot: dir, caseDirs: config.case_dirs, tools: true, web: false }, env, runClaude: (o) => backends.runChild({ ...backend, ...o }), out: io.err, repoRoot });
  io.out(`retrieval run ${runId}: candidate ${cand.name}, ${list.length} case(s), concurrency ${config.concurrency}`);
  const caseLine = (r) => `${r.id} ${r.off_model ? 'OK on another model' : r.state} right file ${yesNo(r, 'right_file')}`;
  // what the run has spent (the pre-flight first), its dearest case, the cases in flight, and why the later cases do not
  // start (once set)
  let spent = (pre && pre.cost_usd) || 0;
  let dearest = 0;
  let inFlight = 0;
  let costUnknown = Boolean(pre) && pre.cost_usd === null;
  let stopped = null;
  const records = await runPool(list, config.concurrency, async (c, i) => {
    // a results folder used before: this case's audit and typed files go before anything is decided (as judged-eval)
    for (const name of ['tool-audit.jsonl', 'typed.txt']) { try { fs.rmSync(path.join(dir, `${c.id}-${name}`), { force: true }); } catch { /* left as it is */ } }
    const guess = dearest > 0 ? dearest : FIRST_CASE_GUESS_USD;
    if (!stopped && config.budget_usd !== null && (!pre || costUnknown || spent + (inFlight + 1) * guess > config.budget_usd + 1e-9)) {
      stopped = costUnknown
        ? `not run: a session before this case stopped with no cost reported, so what the run spent is unknown and its limit of ${config.budget_usd.toFixed(2)} US dollars cannot be held`
        : `not run: the run's limit of ${config.budget_usd.toFixed(2)} US dollars would be passed (${spent.toFixed(2)} spent, ${inFlight} case(s) running, each case taken to cost ${guess.toFixed(2)})`;
    }
    if (stopped) { const r = notRunRecord(c, stopped, words[i]); io.out(caseLine(r)); return r; }
    inFlight += 1;
    let sut;
    try {
      sut = await backends.runSut(sessionCase(c, words[i]), { ...backend, repoRoot, maxTurns: config.max_turns, web: false, runRoot: dir, caseDirs: config.case_dirs, model: config.model, tools: true, auditFile: path.join(dir, `${c.id}-tool-audit.jsonl`), typedFile: path.join(dir, `${c.id}-typed.txt`) });
    } finally {
      inFlight -= 1;
    }
    const r = caseRecord(c, sut, evaluator.map.get(c.id), words[i], config.model, repoRoot);
    io.out(caseLine(r));
    if (r.off_model && !stopped) stopped = `not run: ${c.id} was not measured on the pinned model (its session ran on another model or did not say which), so no later case would count`;
    const turns = Array.isArray(sut.turns) && sut.turns.length ? sut.turns : [sut];
    if (turns.some(backends.ranUnpriced)) costUnknown = true;
    const cost = turns.reduce((a, x) => a + (typeof x.cost_usd === 'number' ? x.cost_usd : 0), 0);
    spent += cost;
    dearest = Math.max(dearest, cost);
    return r;
  });
  const notRun = records.filter((r) => r.state === 'NOT_RUN').length;
  if (notRun) io.out(`${notRun} case(s) did not run: ${stopped}`);
  const payload = {
    run_id: runId, candidate: { name: cand.name, description: cand.description, files: [...cand.files] }, label, head_commit: headCommit(repoRoot),
    started, finished: new Date().toISOString(),
    config: { model: config.model, max_turns: config.max_turns, timeout_ms: config.timeout_ms, tools: true, web: false, follow_up: 'dropped', concurrency: config.concurrency, budget_usd: config.budget_usd, evaluator_sha256: config.evaluator_sha256 },
    spent_usd: spent, preflight: pre, summary: summarize(records), cases: records,
  };
  fs.writeFileSync(path.join(dir, 'results.json'), `${JSON.stringify(payload, null, 2)}\n`);
  fs.writeFileSync(path.join(dir, 'report.md'), renderMarkdown(payload));
  const all = payload.summary.all;
  io.out(`right file ${frac(all.right_file)}, any expected ${frac(all.any_expected)}, ran ${all.ran} of ${all.cases}`);
  io.out(`results: ${path.join(dir, 'results.json')}`);
  io.out(`report: ${path.join(dir, 'report.md')}`);
  return EXIT.OK;
}

// argv without node and script; io { out, err }; deps for tests: { spawn, env, backend, repoRoot, newRunId, graceMs, candidatesDir }.
async function main(argv, io = {}, deps = {}) {
  const out = io.out || ((s) => process.stdout.write(`${s}\n`));
  const err = io.err || ((s) => process.stderr.write(`${s}\n`));
  try {
    const opts = parseArgs(argv);
    if (opts.help) { out(USAGE); return EXIT.OK; }
    return await runCommand(opts, { out, err }, deps);
  } catch (e) {
    if (e instanceof InputError || e instanceof paths.PathRefused || e instanceof cases.CaseFileError) { err(`retrieval run: ${e.message}`); return EXIT.INPUT; }
    if (e instanceof PreflightError) { err(`retrieval run: ${e.message}: no case was started`); return EXIT.INPUT; }
    if (e && e.code && /^E[A-Z]+$/.test(e.code)) { err(`retrieval run: a file could not be read or written (${e.code})`); return EXIT.INPUT; }
    throw e;
  }
}

module.exports = { main, parseArgs, runPool, scoreCase, measures, summarize, counted, median, laneOf, sessionCase, readEvaluator, USAGE };

if (require.main === module) {
  main(process.argv.slice(2)).then((code) => { process.exitCode = code; }, (e) => {
    process.stderr.write(`retrieval run: unexpected error (${e && e.name ? e.name : 'error'})\n`);
    process.exitCode = 1;
  });
}
