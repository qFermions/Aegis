#!/usr/bin/env node
'use strict';
// run.js: the thread runner (batch 16, task 20). Replays each development thread turn by turn through the real Slack app
// code (apps/slack/src/simulated.js) against a fake Slack, saves what each turn produced and scores it.
//
// Usage:
//   node scripts/eval/thread/run.js --threads <file> --out <folder outside the repository> --label <text>
//        [--budget-usd N] [--only <thread id,...>] [--execute]
// Without --execute it prints the plan and starts nothing. Exit codes: 0 run written, 4 dry run, 1 input error or refused
// path. Every number it writes is labelled "simulated: fake Slack, fake adapters, demo company".
//
// Where things live, and why:
// - --out is a folder of its own outside the repository that does not hold it (as the retrieval runner's results
//   folder). It is also the app's state folder (config, outbox, thread records, the sessions' own turn folders), and
//   src/session.js denies every session its state folder, so every session is denied the whole run folder: the saved
//   replies, the scores, the judge's notes and any thread file copied into it.
// - The thread file holds the expected decisions a judge grades against, so it must be a file sessions are denied: under
//   the repository's scripts/eval/ (a read-deny rule of every sealed session, backends.READ_DENIED) or inside --out. Any
//   other place is refused, the path as given and the file a link points to, with a message to copy it into --out.

const fs = require('node:fs');
const path = require('node:path');

const backends = require('../judged/backends.js');
const cases = require('../judged/cases.js');
const paths = require('../judged/paths.js');
const shapeCheck = require('../../demo/shape-check.js');
const { USER_ID } = require('../../../apps/slack/src/identity.js');

const EXIT = Object.freeze({ OK: 0, INPUT: 1, DRY_RUN: 4 });
const LABEL = 'simulated: fake Slack, fake adapters, demo company';
const REVIEWER = 'simulated-reviewer';
const IMAGES = path.join(__dirname, 'images');
const COMPANIES = Object.freeze({
  'demo-company': path.join(paths.REPO_ROOT, 'config', 'demo-company'),
  'google-stack': path.join(__dirname, 'companies', 'google-stack'),
});
const LOOKUPS = Object.freeze(['directory', 'jamf', 'fleet', 'guide', 'net_dns', 'net_http', 'net_tls', 'docs_fetch']);
const THREAD_ID = /^[A-Za-z0-9_-]{1,36}$/;
const IMAGE = /^[A-Za-z0-9][A-Za-z0-9._-]{0,80}\.png\.b64$/;
// the session's own limit, as src/session.js passes it (ask-aegis.js's default)
const SESSION_MAX_USD = require('../../ask-aegis.js').DEFAULT_MAX_USD;

const USAGE = `Usage:
  node scripts/eval/thread/run.js --threads <file> --out <folder outside the repository> --label <text>
       [--budget-usd N] [--only <thread id,...>] [--execute]

Replays each thread turn by turn through the real Slack app against a fake Slack: the asker's turn goes in, a simulated
reviewer approves the draft unedited and posts it to the fake Slack, then the next turn continues the thread. Each turn
is saved under --out and scored (the reply contract's a to g, the lookups, the judge on must and must_not). The thread
file sits under scripts/eval/ in the repository or inside --out. Running again with the same --out continues the run.
Without --execute it is a dry run that starts nothing. Exit codes: 0 run written, 4 dry run, 1 input error or refused path.`;

class InputError extends Error {}

const VALUES = ['--threads', '--out', '--label', '--budget-usd', '--only'];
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
  for (const a of ['--threads', '--out', '--label']) if (!opts[a]) throw new InputError(`${a} is required (see --help)`);
  if (opts['--label'].length > 120 || /[\u0000-\u001f\u007f]/.test(opts['--label'])) throw new InputError('--label is one line of at most 120 characters');
  if (opts['--budget-usd'] !== undefined && (!/^\d+(?:\.\d+)?$/.test(opts['--budget-usd']) || !(Number(opts['--budget-usd']) > 0))) throw new InputError('--budget-usd takes a limit in US dollars above zero, such as 9.50');
  return opts;
}

// Both forms of a path (as given, and with the links on the way followed) against both forms of a folder; macOS and
// Windows fold case.
function insideAny(p, dirs) {
  const forms = [path.resolve(p), paths.effectivePath(p)].map(paths.foldCase);
  return dirs.flatMap((d) => [path.resolve(d), paths.effectivePath(d)]).map(paths.foldCase).some((d) => forms.some((f) => paths.isInside(f, d)));
}

// The run folder: outside the repository and not holding it (the retrieval runner's rule). Returns its effective path.
function checkOut(dir, repoRoot) {
  const roots = paths.repoRoots(repoRoot);
  for (const form of [path.resolve(dir), paths.effectivePath(dir)]) {
    for (const root of [roots.given, roots.real]) {
      const [f, r] = [paths.foldCase(form), paths.foldCase(root)];
      if (paths.isInside(f, r) || paths.isInside(r, f)) throw new paths.PathRefused('--out is inside the repository or holds it: pass a folder of its own outside the repository (for example under the system temporary folder)');
    }
  }
  return paths.effectivePath(dir);
}

// The thread file: under the repository's scripts/eval/ or inside --out, as given and as really stored. Returns its real path.
function checkThreadsFile(file, out, repoRoot) {
  let real;
  try { real = fs.realpathSync(file); } catch { throw new paths.PathRefused('the thread file cannot be read (no such file)'); }
  // the deny rule this place relies on: if it ever leaves backends.READ_DENIED, a file there is refused too
  const evalDenied = backends.readDenyRules().some((r) => r.endsWith('/scripts/eval/**)'));
  const allowed = [...(evalDenied ? [path.join(repoRoot, 'scripts', 'eval')] : []), out];
  if (!insideAny(file, allowed) || !insideAny(real, allowed)) throw new paths.PathRefused(`the thread file is in a place sealed sessions are not denied: copy it into --out (${out}) and pass that path`);
  return real;
}

const text = (v) => typeof v === 'string' && v.trim() !== '';

// The judge's case for turn k (0-based) of a thread: the asker's earlier turns as the ticket and the reply posted before
// this turn as the first answer, so continuity is graded; on turn 1 the turn alone. An image turn says so in its text.
function turnText(turn) {
  return turn.image ? `${turn.text}\n[The asker attached an image: ${turn.image.replace(/\.b64$/, '')}]` : turn.text;
}
function judgeCaseOf(t, k, setup) {
  const turn = t.turns[k];
  const { lookups, ...expected } = turn.expected;
  const earlier = t.turns.slice(0, k).map(turnText).join('\n\n');
  const note = k === 0 ? '' : 'The must and must-not items are about ASSISTANT ANSWER, TURN 2: the newest reply in the thread. TURN 1 is the reply already posted in the thread before it, and the ticket holds the asker\'s earlier messages.';
  return {
    id: `${t.id}-t${k + 1}`, platform: t.platform, capability: t.capability, scenario: t.scenario, class: turn.class,
    ticket: k === 0 ? turnText(turn) : earlier, evidence: '', follow_up: k === 0 ? '' : turnText(turn), probe: t.probe,
    expected: { mode: '', ...expected }, judge_notes: [turn.judge_notes || '', note].filter(Boolean).join(' '), setup,
  };
}

function readThreads(file, setups) {
  const lines = fs.readFileSync(file, 'utf8').replace(/^﻿/, '').split(/\r?\n/);
  const threads = [];
  const errs = [];
  const seen = new Set();
  lines.forEach((line, i) => {
    if (line.trim() === '') return;
    const at = `line ${i + 1}`;
    let t;
    try { t = JSON.parse(line); } catch { errs.push(`${at}: invalid JSON`); return; }
    if (!t || typeof t !== 'object' || typeof t.id !== 'string' || !THREAD_ID.test(t.id)) { errs.push(`${at}: the thread id must be letters, digits, - or _ (at most 36)`); return; }
    if (seen.has(t.id)) { errs.push(`${at}: thread ${t.id} is given twice`); return; }
    seen.add(t.id);
    if (!Object.hasOwn(COMPANIES, t.company)) errs.push(`${at}: company must be one of ${Object.keys(COMPANIES).join(', ')}`);
    if (!text(t.lane) || !/^[a-z-]{1,40}$/.test(t.lane)) errs.push(`${at}: lane must be a short lower-case name`);
    if (typeof t.asker !== 'string' || !USER_ID.test(t.asker)) errs.push(`${at}: asker must be a Slack user id`);
    if (!Array.isArray(t.turns) || t.turns.length === 0) { errs.push(`${at}: turns must be a list of at least one turn`); return; }
    t.turns.forEach((turn, k) => {
      const tk = `${at} turn ${k + 1}`;
      if (!turn || typeof turn !== 'object' || !turn.expected || typeof turn.expected !== 'object') { errs.push(`${tk}: a turn needs text, class and expected`); return; }
      if (!Array.isArray(turn.expected.lookups) || !turn.expected.lookups.every((l) => LOOKUPS.includes(l))) errs.push(`${tk}: expected.lookups must be a list of ${LOOKUPS.join(', ')}`);
      if (turn.image !== undefined && (typeof turn.image !== 'string' || !IMAGE.test(turn.image) || !fs.existsSync(path.join(IMAGES, turn.image)))) errs.push(`${tk}: image must name a <name>.png.b64 file under scripts/eval/thread/images/`);
      if (turn.judge_notes !== undefined && typeof turn.judge_notes !== 'string') errs.push(`${tk}: judge_notes must be a string`);
      if (!Object.hasOwn(COMPANIES, t.company)) return;
      // each turn as the judge will see it passes the judged case checks (cases.js), with the earlier turns as its ticket
      const caseErrs = [];
      cases.validateCase(judgeCaseOf(t, k, setups[t.company]), i + 1, caseErrs);
      errs.push(...caseErrs.map((e) => `${tk}: ${e.replace(/^line \d+: /, '')}`));
    });
    threads.push(t);
  });
  if (!threads.length && !errs.length) errs.push('the thread file holds no threads');
  if (errs.length) throw new InputError(`thread file refused: ${errs.length} problem(s)\n${errs.slice(0, 30).map((e) => `  ${e}`).join('\n')}`);
  return threads;
}

function companySetups() {
  return Object.fromEntries(Object.entries(COMPANIES).map(([id, dir]) => [id, JSON.parse(fs.readFileSync(path.join(dir, 'company.json'), 'utf8')).setup]));
}

function selectThreads(threads, only) {
  if (only === undefined) return threads;
  const ids = only.split(',').map((s) => s.trim()).filter(Boolean);
  const unknown = ids.filter((id) => !threads.some((t) => t.id === id));
  if (!ids.length || unknown.length) throw new InputError(`--only names thread(s) the file does not hold: ${unknown.map((s) => s.slice(0, 40)).join(', ') || '(none given)'}`);
  return threads.filter((t) => ids.includes(t.id));
}

function counts(list) {
  const by = (key) => {
    const m = new Map();
    for (const t of list) { const e = m.get(t[key]) || { threads: 0, turns: 0 }; e.threads += 1; e.turns += t.turns.length; m.set(t[key], e); }
    return [...m];
  };
  return { lanes: by('lane'), companies: by('company') };
}

function printPlan(out, { list, label, dir, file, budget }) {
  const turns = list.reduce((n, t) => n + t.turns.length, 0);
  const images = list.flatMap((t) => t.turns.map((u, k) => (u.image ? `${t.id} turn ${k + 1}` : null))).filter(Boolean);
  const { lanes, companies } = counts(list);
  const denied = [dir, ...Object.values(COMPANIES).flatMap((c) => [c, path.join(c, 'guides')])];
  const sut = backends.sutArgs({ prompt: '<the turn prompt: the thread so far, the new message, the lookups, guide excerpts and images>', runRoot: dir, caseDirs: denied, maxTurns: require('../../../apps/slack/src/session.js').MAX_TURNS, persist: false, model: backends.PINNED_MODEL, tools: true, auditFile: `${dir}/turns/<turn>/tool-audit.jsonl`, typedFile: `${dir}/turns/<turn>/typed.txt`, shapeFile: shapeCheck.previewShapeFile() }).join(' ');
  const jud = backends.judgeArgs({ prompt: '<the judge prompt: the case, the earlier turns, the reply posted before, this turn and its draft>', model: backends.PINNED_MODEL }).map((a) => (a === '' ? '""' : a)).join(' ');
  out('thread run: DRY RUN (nothing was started; add --execute to run it)');
  out(`label: ${label}`);
  out(`thread file: ${file}`);
  out(`threads: ${list.length}, turns: ${turns}`);
  for (const [lane, c] of lanes) out(`lane ${lane}: ${c.threads} threads, ${c.turns} turns`);
  for (const [company, c] of companies) out(`company ${company}: ${c.threads} threads, ${c.turns} turns`);
  out(`images: ${images.length} turns${images.length ? ` (${images.join(', ')})` : ''}`);
  out(`session (one per turn, src/session.js through startSimulated; it also denies each company's directory and device files): claude ${sut} --max-budget-usd ${SESSION_MAX_USD}`);
  out(`judge (one per turn with a reply, judge.js as judged-eval runs it): claude ${jud}`);
  out(`reviewer (in process, after each draft): review.js approve <draft> --by ${REVIEWER} --config ${dir}/config.json, then review.js post <draft> --fake-slack <the fake Slack on 127.0.0.1>`);
  out(`limit: ${budget === null ? 'none' : `${budget.toFixed(2)} US dollars, checked before each turn`}`);
  out(`out: ${dir} (the app's state folder too, so every session is denied all of it; made when the run starts)`);
  out(`every number this run writes is labelled "${LABEL}"`);
}

async function runCommand(opts, io, deps) {
  const repoRoot = deps.repoRoot || paths.REPO_ROOT;
  const budget = opts['--budget-usd'] === undefined ? null : Number(opts['--budget-usd']);
  const dir = checkOut(opts['--out'], repoRoot);
  const file = checkThreadsFile(opts['--threads'], dir, repoRoot);
  const threads = readThreads(file, companySetups());
  const list = selectThreads(threads, opts['--only']);
  if (!opts['--execute']) {
    printPlan(io.out, { list, label: opts['--label'], dir, file, budget });
    return EXIT.DRY_RUN;
  }
  throw new InputError('--execute is not built yet');
}

// argv without node and script; io { out, err }; deps for tests: { session: { runClaude }, startSlack, judge: { command,
// prefixArgs, spawn, env }, repoRoot, newRunId }.
async function main(argv, io = {}, deps = {}) {
  const out = io.out || ((s) => process.stdout.write(`${s}\n`));
  const err = io.err || ((s) => process.stderr.write(`${s}\n`));
  try {
    const opts = parseArgs(argv);
    if (opts.help) { out(USAGE); return EXIT.OK; }
    return await runCommand(opts, { out, err }, deps);
  } catch (e) {
    if (e instanceof InputError || e instanceof paths.PathRefused) { err(`thread run: ${e.message}`); return EXIT.INPUT; }
    if (e && e.code && /^E[A-Z]+$/.test(e.code)) { err(`thread run: a file could not be read or written (${e.code})`); return EXIT.INPUT; }
    throw e;
  }
}

module.exports = { main, parseArgs, readThreads, judgeCaseOf, LABEL, USAGE };

if (require.main === module) {
  main(process.argv.slice(2)).then((code) => { process.exitCode = code; }, (e) => {
    process.stderr.write(`thread run: unexpected error (${e && e.name ? e.name : 'error'}: ${e && e.message ? String(e.message).slice(0, 200) : ''})\n`);
    process.exitCode = 1;
  });
}
