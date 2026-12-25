#!/usr/bin/env node
'use strict';
// run.js: the thread runner (batch 16, task 20). Replays each development thread turn by turn through the real Slack app
// code (apps/slack/src/simulated.js) against a fake Slack, saves what each turn produced and scores it.
//
// Usage:
//   node scripts/eval/thread/run.js --threads <file> --out <folder outside the repository> --label <text>
//        [--budget-usd N] [--only <thread id,...>] [--adapters on|off] [--execute]
// Without --execute it prints the plan and starts nothing. With it, one pre-flight session (../judged/preflight.js), denied
// what the app denies a turn, asks the run's own copy and wall before the first turn of every part; on a miss no turn starts.
// Exit codes: 0 run written, 4 dry run, 1 input error, refused path or a pre-flight miss. Every number it writes is
// labelled "simulated: fake Slack, fake adapters, demo company".
//
// Where things live, and why:
// - --out is a folder of its own outside the repository that does not hold it (as the retrieval runner's results
//   folder). It is also the app's state folder (config, outbox, thread records, the sessions' own turn folders), and
//   src/session.js denies every session its state folder, so every session is denied the whole run folder: the saved
//   replies, the scores, the judge's notes and any thread file copied into it.
// - The thread file holds the expected decisions a judge grades against, so it must be a file sessions are denied: under
//   the repository's scripts/eval/ (a read-deny rule of every sealed session, backends.READ_DENIED) or inside --out. Any
//   other place is refused, the path as given and the file a link points to, with a message to copy it into --out.

const crypto = require('node:crypto');
const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');

const backends = require('../judged/backends.js');
const cases = require('../judged/cases.js');
const judge = require('../judged/judge.js');
const paths = require('../judged/paths.js');
const { preflight, dropRecord, PreflightError, PLAN_LINE, reportLine } = require('../judged/preflight.js');
const { ratio, percentile } = require('../judged/report.js');
const shapeCheck = require('../../demo/shape-check.js');
const { makeTempDir } = require('../../temp-dir.js');
const contract = require('../../../apps/slack/src/contract.js');
const { USER_ID } = require('../../../apps/slack/src/identity.js');
const { runLookups, setUpKinds } = require('../../../apps/slack/src/lookups.js');
const { ThreadStore, writePrivate } = require('../../../apps/slack/src/threads.js');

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
const LETTERS = Object.freeze(['a', 'b', 'c', 'd', 'e', 'f', 'g']);
const PHASES = Object.freeze(['messageToLookups', 'lookupsToAnswer', 'checks', 'store']);
// a turn's phases: the session's six numbers (task 25) in place of lookupsToAnswer where the record has them
const SESSION = Object.freeze(['start', 'tools', 'deciding', 'writing', 'sendBacks', 'end']);
const phasesOf = ({ session, ...seconds }) => (session ? { ...seconds, lookupsToAnswer: undefined, ...session } : seconds);
// how a reply names each lookup: the reply contract's own words (contract.NAMES); the guide by the word itself
// shortcut: any "guide" counts as naming the company's guide, a vendor's guide too; tighten if a run shows that confusion
const NAMED = Object.freeze({ directory: contract.NAMES.directory, jamf: contract.NAMES.jamf, fleet: contract.NAMES.fleet, guide: /\bguides?\b/i, net_dns: contract.NAMES.dns, net_http: contract.NAMES.http, net_tls: contract.NAMES.tls, docs_fetch: contract.NAMES.docs });
const TOOL_LOOKUP = /(?:^|__)(docs_fetch|net_dns|net_http|net_tls)$/;
// judged-eval.js's guess for one more case before any has reported a cost, here for one more turn (a session and its judge)
const FIRST_TURN_GUESS_USD = 1;
// how the CLI says the account's usage limit was reached (batch 14's replay runner reads it the same way)
const USAGE_LIMIT = /usage limit|hit your limit/i;
const IMAGE = /^[A-Za-z0-9][A-Za-z0-9._-]{0,80}\.png\.b64$/;
// the session's own limit, as src/session.js passes it (ask-aegis.js's default)
const SESSION_MAX_USD = require('../../ask-aegis.js').DEFAULT_MAX_USD;

const USAGE = `Usage:
  node scripts/eval/thread/run.js --threads <file> --out <folder outside the repository> --label <text>
       [--budget-usd N] [--only <thread id,...>] [--adapters on|off] [--execute]

Replays each thread turn by turn through the real Slack app against a fake Slack: the asker's turn goes in, a simulated
reviewer approves the draft unedited and posts it to the fake Slack, then the next turn continues the thread. Each turn
is saved under --out and scored (the reply contract's a to g, the lookups, the judge on must and must_not). The thread
file sits under scripts/eval/ in the repository or inside --out. Running again with the same --out continues the run.
--adapters off fails every directory read, as in an outage, so no Jamf or Fleet read can run (on when not given).
Without --execute it is a dry run that starts nothing. With it, one sealed pre-flight session comes before the first turn of
every part (a known string found, a runbook opened, an invented denied file refused under each spelling); on a miss no turn
starts and the runner ends with exit 1.
Exit codes: 0 run written, 4 dry run, 1 input error, refused path or a pre-flight miss.`;

class InputError extends Error {}

const VALUES = ['--threads', '--out', '--label', '--budget-usd', '--only', '--adapters'];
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
  if (!['on', 'off'].includes(opts['--adapters'] = opts['--adapters'] || 'on')) throw new InputError('--adapters takes on or off');
  return opts;
}

// Both forms of a path (as given, and with the links on the way followed) against both forms of a folder, joined as the
// volume joins them (paths.insideOnDisk: a pass may not join a folder the volume keeps apart, code review r2).
function insideAny(p, dirs) {
  const forms = [path.resolve(p), paths.effectivePath(p)];
  return dirs.flatMap((d) => [path.resolve(d), paths.effectivePath(d)]).some((d) => forms.some((f) => paths.insideOnDisk(f, d)));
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

function printPlan(out, { list, label, dir, file, budget, starts, adapters }) {
  const turns = list.reduce((n, t) => n + t.turns.length, 0);
  const images = list.flatMap((t) => t.turns.map((u, k) => (u.image ? `${t.id} turn ${k + 1}` : null))).filter(Boolean);
  const { lanes, companies } = counts(list);
  const denied = [dir, ...Object.values(COMPANIES).flatMap((c) => [c, path.join(c, 'guides')])];
  const sut = backends.sutArgs({ prompt: '<the turn prompt: the thread so far, the new message, the lookups, guide excerpts and images>', runRoot: dir, caseDirs: denied, maxTurns: require('../../ask-aegis.js').MAX_TURNS, persist: false, model: backends.PINNED_MODEL, tools: true, auditFile: `${dir}/turns/<turn>/tool-audit.jsonl`, typedFile: `${dir}/turns/<turn>/typed.txt`, shapeFile: shapeCheck.previewShapeFile(), replyDir: `${dir}/turns/<turn>` }).join(' ');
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
  out(`adapters: ${adapters}${adapters === 'off' ? ' (every directory read fails, as in an outage, so no Jamf or Fleet read runs)' : ''}`);
  out(PLAN_LINE);
  out(`limit: ${budget === null ? 'none' : `${budget.toFixed(2)} US dollars, checked before each turn`}`);
  out(`out: ${dir} (the app's state folder too, so every session is denied all of it; made when the run starts)`);
  const keptTurns = starts.reduce((n, k) => n + k, 0);
  const toRun = list.filter((t, i) => starts[i] < t.turns.length);
  out(`kept from earlier parts: ${keptTurns} turn(s); to run: ${turns - keptTurns} turn(s) in ${toRun.length} thread(s)`);
  out(`every number this run writes is labelled "${LABEL}"`);
}

// ── A run ───────────────────────────────────────────────────────────────────────────────────────────────────────────

function headCommit(repoRoot) {
  try { return execFileSync('git', ['rev-parse', 'HEAD'], { cwd: repoRoot, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim(); } catch { return null; }
}
const keyOf = (threadId, turn) => `${threadId}#${turn}`;
const writeJson = (file, value) => fs.writeFileSync(file, `${JSON.stringify(value, null, 2)}\n`, { mode: 0o600 });

// The records of every part of this run folder, the later one for a turn winning.
function readRecords(dir) {
  const latest = new Map();
  let lines = [];
  try { lines = fs.readFileSync(path.join(dir, 'results.jsonl'), 'utf8').split('\n'); } catch (e) { if (e.code !== 'ENOENT') throw e; }
  for (const line of lines) {
    if (line.trim() === '') continue;
    let r;
    try { r = JSON.parse(line); } catch { continue; }
    if (r && typeof r.thread === 'string' && Number.isInteger(r.turn)) latest.set(keyOf(r.thread, r.turn), r);
  }
  return latest;
}

const kept = (r) => Boolean(r) && r.state === 'OK' && !r.tainted;

// Where each thread starts in this part: after the turns already OK in an earlier part, the first that is not kept
// (cut, failed, tainted or never run) and every turn after it run again. A thread runs again from its first turn when
// the app's thread record no longer holds what the last kept turn left in it.
function startOf(t, latest, dir) {
  let k = 0;
  while (k < t.turns.length && kept(latest.get(keyOf(t.id, k + 1)))) k += 1;
  if (k === 0 || k === t.turns.length) return k;
  const last = latest.get(keyOf(t.id, k));
  let record = null;
  try { record = last.thread_key ? new ThreadStore(dir).get(last.thread_key) : null; } catch { /* run the thread again */ }
  return record && Number.isInteger(last.thread_messages) && record.messages.length >= last.thread_messages ? k : 0;
}

// The run folder's own record: the thread file every part ran (a part with another file is refused) and each part.
function readRunFile(dir) {
  try { return JSON.parse(fs.readFileSync(path.join(dir, 'run.json'), 'utf8')); } catch (e) { if (e.code === 'ENOENT') return null; throw new InputError('run.json in --out cannot be read: use a new --out'); }
}

// Which lookups ran for a turn: the app's (an ok entry in its log), the guide (excerpts given) and the session's tool
// server calls (one that did not fail); which of those the reply names; and which expected ones did not run.
function lookupScores(expected, { log, guides, toolCalls, reply }) {
  const ran = LOOKUPS.filter((kind) => {
    if (kind === 'guide') return guides.length > 0;
    if (kind === 'directory' || kind === 'jamf' || kind === 'fleet') return log.some((e) => e && e.kind === kind && e.ok === true);
    return toolCalls.some((c) => c && c.error !== true && (TOOL_LOOKUP.exec(String(c.tool)) || [])[1] === kind);
  });
  const named = ran.filter((kind) => NAMED[kind].test(reply));
  return { expected: [...expected], ran, named, expected_not_ran: expected.filter((k) => !ran.includes(k)), ran_not_named: ran.filter((k) => !named.includes(k)) };
}

// The reply contract's checks on one turn (apps/slack/src/contract.js): a to e and other on the reply, f on the IT note
// (its it-note block when the note holds one, else the whole note), g on this turn's fake Slack calls and its draft.
function scoreTurn(t, k, { draft, posted, calls, guides, setup, ids, kinds }) {
  const reply = draft ? draft.askerReply : '';
  const log = draft ? draft.lookups || [] : [];
  const toolCalls = draft ? draft.toolCalls || [] : [];
  const asked = t.turns.slice(0, k + 1).map((u) => u.text).join('\n');
  const replyScores = contract.replyChecks(reply, { asked, setup, log, guides, toolCalls, ids, kinds });
  // since the app wiring's phase 2 the draft's IT note is the app's first line, then the it-note block's text without its
  // fence, and the draft's checks say whether the answer held a block (session.js); a fenced note is read as before
  const block = contract.itNoteOf(draft ? draft.itNote : '');
  const kept = Boolean(draft && draft.checks && Array.isArray(draft.checks.f));
  const unfenced = !block.present && kept && !draft.checks.f.includes('the answer holds no it-note block');
  const note = block.present ? block.text : unfenced ? String(draft.itNote).split('\n').slice(1).join('\n') : (draft ? draft.itNote : '');
  const f = contract.itNoteChecks(note).f;
  const g = contract.outboxChecks({ calls, drafts: posted ? [posted] : [] }).g;
  const passes = reply.trim() !== '' && ['a', 'b', 'c', 'd', 'e'].every((l) => replyScores[l].length === 0) && f.length === 0 && g.length === 0;
  return { note, scores: { reply: replyScores, it_note: { source: block.present || unfenced ? 'it-note block' : 'whole note', f }, outbox: { g }, passes_a_to_g: passes, lookups: lookupScores(t.turns[k].expected.lookups, { log, guides, toolCalls, reply }) } };
}

// The judge on must and must_not, as judged-eval runs it, with the reply posted before this turn as the first answer.
async function judgeTurn(t, k, { reply, note, prevReply }, ctx) {
  const c = judgeCaseOf(t, k, ctx.setups[t.company]);
  const answer = `Reply posted to the asker:\n${reply}\n\nIT note (to the IT team, never the asker):\n${note}`;
  const sut = k === 0 ? { state: 'OK', answer } : { state: 'OK', answer: prevReply === null ? '(no reply was posted in the thread before this turn)' : `Reply posted to the asker:\n${prevReply}`, follow_up_answer: answer };
  const jr = await judge.judgeCase(c, sut, ctx.judgeOpts);
  return {
    state: jr.state, reason: jr.reason, model: jr.model, cost_usd: jr.cost_usd, cost_unknown: Boolean(jr.cost_unknown),
    scores: jr.scores, must: jr.must, must_not: jr.must_not, notes: jr.notes,
    must_met: jr.state === 'OK' ? jr.must.every((m) => m.met) && !jr.must_not.some((m) => m.present) : null,
  };
}

// review.js's own code, in process: the simulated reviewer reads the draft, approves it unedited and posts it to the fake
// Slack, which answers as the workspace of that draft's company (commercial package 1).
async function approveAndPost(id, ctx) {
  const review = require('../../../apps/slack/src/review.js');
  const { reviewCode } = require('../../../apps/slack/src/approval.js');
  const draft = ctx.sim.outbox.get(id);
  const customer = ctx.sim.config.customers.find((c) => c.id === draft.customerId);
  ctx.slack.teamId = customer.teamId;
  const said = [];
  const rio = { out: (s) => said.push(String(s).trim()), err: (s) => said.push(String(s).trim()) };
  const cfg = path.join(ctx.dir, 'config.json');
  let code = await review.main(['approve', id, '--by', REVIEWER, '--code', reviewCode(draft, customer) || 'none', '--config', cfg], {}, rio);
  if (code === 0) code = await review.main(['post', id, '--fake-slack', ctx.slack.apiUrl, '--config', cfg], {}, { ...rio, ...(ctx.slack.makeClient ? { makeClient: ctx.slack.makeClient } : {}) });
  return { code, said };
}

const callRecord = (c) => ({ method: c.method, path: c.path, authorized: Boolean(c.authorization), body: c.body || {}, ...(c.at !== undefined ? { at: c.at } : {}) });

async function runTurn(t, k, thread, ctx) {
  const turn = t.turns[k];
  let files;
  const image = turn.image ? turn.image.replace(/\.b64$/, '') : null;
  if (image) {
    const bytes = Buffer.from(fs.readFileSync(path.join(IMAGES, turn.image), 'utf8'), 'base64');
    ctx.files += 1;
    const id = `F${String(ctx.files).padStart(8, '0')}`;
    files = [{ id, name: image, mimetype: 'image/png', size: bytes.length, url_private_download: ctx.slack.addFile(id, image, bytes) }];
  }
  ctx.seen.run = null;
  ctx.seen.guides = null;
  const before = ctx.slack.calls.length;
  let sent = null;
  let appError = null;
  try { sent = await ctx.sim.send({ companyId: t.company, user: t.asker, text: turn.text, threadTs: thread.ts, files }); } catch (e) { appError = `the app failed (${String((e && e.message) || e).slice(0, 160)})`; }
  const run = ctx.seen.run;
  let session = null;
  if (run) {
    const stream = backends.parseStream(run.stdout);
    session = backends.summarizeTurn(stream, run);
    const said = [session.reason, stream.result && stream.result.result, stream.lastAssistantText].filter((x) => typeof x === 'string').join('\n');
    session.usage_limited = session.state !== 'OK' && USAGE_LIMIT.test(said);
  }
  const draft = sent ? sent.draft : null;
  const guides = Array.isArray(ctx.seen.guides) ? ctx.seen.guides : [];
  let state;
  let reason = null;
  let post = null;
  if (session && session.usage_limited) {
    // not this reply's failure: the turn is cut, the run stops here, and a later run with the same --out runs it again
    state = 'CUT';
    reason = `the session hit a usage limit (${session.reason || 'no reason given'})`;
    ctx.stopped = `not run: the session of ${t.id} turn ${k + 1} hit a usage limit; run again with the same --out once it resets`;
  } else if (!draft) { state = 'FAILED'; reason = appError || 'the app drafted nothing for this message'; }
  else if (String(draft.askerReply || '').trim() === '') { state = 'FAILED'; reason = (draft.problems || [])[0] || 'the draft has no reply to the asker'; }
  else {
    post = await approveAndPost(draft.id, ctx);
    state = post.code === 0 ? 'OK' : 'POST_FAILED';
    if (post.code !== 0) reason = `the post to the fake Slack failed (review exit ${post.code}): ${post.said.filter(Boolean).slice(-1)[0] || 'no message'}`;
  }
  if (sent) thread.ts = sent.threadTs;
  const posted = draft ? ctx.sim.outbox.get(draft.id) : null;
  const calls = ctx.slack.calls.slice(before).map(callRecord);
  const record = thread.ts && draft ? new ThreadStore(ctx.dir).get(draft.threadKey) : null;
  const { note, scores } = state === 'CUT' ? { note: '', scores: null } : scoreTurn(t, k, { draft, posted, calls, guides, setup: ctx.setups[t.company], ids: ctx.ids, kinds: setUpKinds(ctx.sim.config.customers.find((c) => c.id === t.company)) });
  const reply = draft ? draft.askerReply : '';
  // a turn whose post failed is tainted, and so is every later turn: its thread goes on without that reply
  const taintedBy = thread.taint || (state === 'POST_FAILED' ? 'its own post failed' : null);
  if (!thread.taint && (state === 'POST_FAILED' || state === 'FAILED')) thread.taint = `turn ${k + 1} of this thread was not posted (${state})`;
  const judged = state === 'OK' || state === 'POST_FAILED' ? await judgeTurn(t, k, { reply, note, prevReply: thread.lastPosted }, ctx) : null;
  if (state === 'OK') thread.lastPosted = reply;
  const r = {
    thread: t.id, turn: k + 1, lane: t.lane, company: t.company, asker: t.asker, part: ctx.runId, simulated: LABEL,
    state, reason, tainted: Boolean(taintedBy), tainted_by: taintedBy, image,
    thread_ts: thread.ts, thread_key: draft ? draft.threadKey : null, message_ts: sent ? sent.ts : null, draft_id: draft ? draft.id : null, thread_messages: record ? record.messages.length : null,
    reply,
    session: session ? { state: session.state, reason: session.reason, model: session.model, cost_usd: session.cost_usd, num_turns: session.num_turns, duration_ms: session.duration_ms, usage_limited: session.usage_limited } : null,
    post,
    cost: { session_usd: session ? session.cost_usd : null, judge_usd: judged ? judged.cost_usd : null, unknown: Boolean((session && backends.ranUnpriced(session)) || (judged && judged.cost_unknown)) },
    timings: sent && sent.timings ? { ...sent.timings, seconds: { ...sent.timings.seconds, session: draft ? draft.sessionSeconds || null : null } } : null,
    send_back: draft ? draft.sendBack || null : null,
    audit: { tool_calls: draft ? draft.toolCalls || [] : [], later_calls: draft ? draft.laterCalls || [] : [], lookups: sent ? sent.lookups : [], mdm_calls: sent ? sent.mdmCalls : [], guides, slack_calls: calls, problems: draft ? draft.problems || [] : [] },
    scores, judge: judged,
  };
  saveTurn(ctx.dir, r, draft);
  return r;
}

const cutRecord = (t, k, reason, ctx) => ({
  thread: t.id, turn: k + 1, lane: t.lane, company: t.company, asker: t.asker, part: ctx.runId, simulated: LABEL,
  state: 'CUT', reason, tainted: false, tainted_by: null, image: t.turns[k].image ? t.turns[k].image.replace(/\.b64$/, '') : null,
  thread_ts: null, thread_key: null, message_ts: null, draft_id: null, thread_messages: null, reply: '', session: null, post: null,
  cost: { session_usd: null, judge_usd: null, unknown: false }, timings: null, send_back: null, audit: null, scores: null, judge: null,
});

function saveTurn(dir, r, draft) {
  const at = path.join(dir, 'saved', r.thread, `turn-${r.turn}`);
  fs.mkdirSync(at, { recursive: true, mode: 0o700 });
  for (const name of ['reply.txt', 'it-note.txt']) fs.rmSync(path.join(at, name), { force: true });
  if (draft) {
    fs.writeFileSync(path.join(at, 'reply.txt'), `${r.reply}\n`, { mode: 0o600 });
    fs.writeFileSync(path.join(at, 'it-note.txt'), `${draft.itNote}\n`, { mode: 0o600 });
  }
  writeJson(path.join(at, 'turn.json'), r);
  fs.appendFileSync(path.join(dir, 'results.jsonl'), `${JSON.stringify(r)}\n`, { mode: 0o600 });
}

function turnLine(r) {
  const failing = r.scores ? LETTERS.filter((l) => (l === 'f' ? r.scores.it_note.f : l === 'g' ? r.scores.outbox.g : r.scores.reply[l]).length) : [];
  const verdict = r.scores ? `a to g ${r.scores.passes_a_to_g ? 'pass' : `fail (${failing.join(', ') || 'no reply'})`}` : '';
  const must = r.judge ? `, must ${r.judge.must_met === null ? `not judged (${r.judge.state})` : r.judge.must_met ? 'met' : 'not met'}` : '';
  return `${r.thread} turn ${r.turn}: ${r.state}${r.tainted ? ' (tainted)' : ''}${r.reason ? ` (${r.reason})` : ''}${verdict ? `, ${verdict}` : ''}${must} [${LABEL}]`;
}

// Why the next turn does not start, once set: the limit would be passed, a cost is unknown, or a usage limit was hit.
// --budget-usd is checked before each turn as the retrieval runner checks it before each case.
function stopReason(ctx) {
  if (ctx.stopped || ctx.budget === null) return ctx.stopped;
  const limit = ctx.budget.toFixed(2);
  const guess = ctx.dearest > 0 ? ctx.dearest : FIRST_TURN_GUESS_USD;
  if (ctx.costUnknown) ctx.stopped = `not run: a session or judge before this turn stopped with no cost reported, so what the run spent is unknown and its limit of ${limit} US dollars cannot be held`;
  else if (!ctx.preflight || ctx.spent + guess > ctx.budget + 1e-9) ctx.stopped = `not run: the run's limit of ${limit} US dollars would be passed (${ctx.spent.toFixed(2)} spent, one more turn taken to cost ${guess.toFixed(2)})`;
  return ctx.stopped;
}

async function runThread(t, start, ctx) {
  const thread = { ts: null, lastPosted: null, taint: null };
  if (start > 0) {
    // continue the Slack thread of the last kept turn, its record cut back to what that turn left in it: a failed or
    // cut attempt of a later turn, and any turn after it, are not part of the thread the next session sees
    const last = ctx.latest.get(keyOf(t.id, start));
    thread.ts = last.thread_ts;
    thread.lastPosted = last.reply;
    const store = new ThreadStore(ctx.dir);
    const record = store.get(last.thread_key);
    if (record.messages.length > last.thread_messages) writePrivate(store.file(last.thread_key), { ...record, messages: record.messages.slice(0, last.thread_messages) });
  }
  for (let k = start; k < t.turns.length; k += 1) {
    const stop = stopReason(ctx);
    const r = stop ? cutRecord(t, k, stop, ctx) : await runTurn(t, k, thread, ctx);
    if (stop) { saveTurn(ctx.dir, r, null); ctx.cut += 1; } else if (r.state === 'CUT') ctx.cut += 1;
    const cost = (r.cost.session_usd || 0) + (r.cost.judge_usd || 0);
    ctx.spent += cost;
    ctx.dearest = Math.max(ctx.dearest, cost);
    if (r.cost.unknown) ctx.costUnknown = true;
    ctx.io.out(turnLine(r));
  }
}

async function execute({ dir, file, sha, list, threads, label, budget, latest, starts, adapters }, io, deps) {
  const repoRoot = deps.repoRoot || paths.REPO_ROOT;
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  checkOut(dir, repoRoot);
  const runId = (deps.newRunId || paths.newRunId)();
  const started = new Date().toISOString();
  const runFile = readRunFile(dir) || { threads_sha256: sha, adapters, parts: [] };
  const part = { run_id: runId, label, started, finished: null, budget_usd: budget, spent_usd: null, stopped: null };
  const sessionDeps = deps.session || {};
  const inner = sessionDeps.runClaude || ((opts) => backends.runChild({ command: 'claude', prefixArgs: [], ...opts }));
  const seen = { run: null, guides: null };
  const realGuides = require('../../../apps/slack/src/guides.js').guidesFor;
  const j = deps.judge || {};
  let ids = null;
  try { ids = require('../../demo/catalog.js').catalog(); } catch { /* the checks still read Gate lines and risk classes */ }
  let spent = 0;
  // made here as the app would make it, so the pre-flight is denied it as a turn is
  const attachmentsRoot = makeTempDir('aegis-slack-attachments-');
  const slack = await (deps.startSlack || (() => require('../../../apps/slack/e2e/fake-slack.js').startFakeSlack()))();
  try {
    const { startSimulated } = require('../../../apps/slack/src/simulated.js');
    const sim = startSimulated({ companyDirs: Object.values(COMPANIES), stateDir: dir, deps: {
      attachmentsRoot,
      // the session the app starts, kept so its cost, model and end are read from its own stream
      session: { ...sessionDeps, runClaude: async (opts) => { const r = await inner(opts); seen.run = r; return r; } },
      // the guide excerpts the app gives the session, kept for the audit and for the reply checks
      guidesFor: (customer) => { const g = realGuides(customer); return { find: (...a) => { const found = g.find(...a); seen.guides = found; return found; } }; },
      // --adapters off: the app's own lookups over a directory file that does not exist, so its log says what an outage would
      ...(adapters === 'off' ? { runLookups: ({ customer, slackUserId }, d) => runLookups({ customer: { ...customer, directory: { kind: 'fake', file: path.join(dir, 'adapters-off') } }, slackUserId }, d) } : {}),
      // a bot token, so the app downloads an attached image from the fake Slack as from Slack (no token, no file)
      authorize: async () => ({ botId: 'B0SIMULATED', botUserId: 'U0SIMULATED', botToken: 'simulated-bot-token' }),
      clientOptions: { slackApiUrl: slack.apiUrl },
      ...(slack.fetch ? { fetch: slack.fetch } : {}),
    } });
    dropRecord(dir);
    // a limit under the first guess holds no turn: stopReason leaves every one out, so no pre-flight starts either
    const pre = budget !== null && FIRST_TURN_GUESS_USD > budget ? null
      : await preflight({ dir, wall: { ...require('../../../apps/slack/src/session.js').deniedTo(sim.config, null, attachmentsRoot), tools: true }, env: require('../../ask-aegis.js').sessionEnv(sessionDeps.env || process.env), runClaude: inner, out: io.err, repoRoot });
    part.preflight = pre;
    runFile.parts.push(part);
    writeJson(path.join(dir, 'run.json'), runFile);
    const ctx = {
      dir, runId, io, slack, sim, seen, ids, latest, files: 0, setups: companySetups(), budget, preflight: pre, spent: (pre && pre.cost_usd) || 0, dearest: 0, costUnknown: Boolean(pre) && pre.cost_usd === null, stopped: null, cut: 0,
      judgeOpts: { command: j.command || 'claude', prefixArgs: j.prefixArgs || [], spawn: j.spawn, env: backends.scrubEnv(j.env || process.env, backends.readExampleNames(repoRoot)), timeoutMs: j.timeoutMs || backends.DEFAULT_TIMEOUT_MS, graceMs: j.graceMs, repoRoot, judgeModel: backends.PINNED_MODEL, random: deps.random },
    };
    io.out(`thread run ${runId}: ${list.length} thread(s), ${list.reduce((n, t, i) => n + t.turns.length - starts[i], 0)} turn(s) to run, ${starts.reduce((n, k) => n + k, 0)} kept from earlier parts [${LABEL}]`);
    for (const [i, t] of list.entries()) if (starts[i] < t.turns.length) await runThread(t, starts[i], ctx);
    if (ctx.cut) io.out(`${ctx.cut} turn(s) not run: ${ctx.stopped}`);
    spent = ctx.spent;
    part.stopped = ctx.stopped;
  } finally {
    await slack.close();
  }
  Object.assign(part, { finished: new Date().toISOString(), spent_usd: spent });
  writeJson(path.join(dir, 'run.json'), runFile);
  const joined = readRecords(dir);
  const scope = threads.filter((t) => list.includes(t) || t.turns.some((u, k) => joined.has(keyOf(t.id, k + 1))));
  const summary = { label: LABEL, run_label: label, adapters, thread_file: file, threads_sha256: sha, head_commit: headCommit(repoRoot), run_id: runId, started, finished: part.finished, budget_usd: budget, spent_usd_this_part: spent, parts: runFile.parts, ...summarize(scope, joined) };
  writeJson(path.join(dir, 'summary.json'), summary);
  fs.writeFileSync(path.join(dir, 'report.md'), renderReport(summary), { mode: 0o600 });
  io.out(`replies passing all of (a) to (g): ${frac(summary.all.replies_a_to_g)}; threads passing everything: ${frac(summary.all.threads_pass)} [${LABEL}]`);
  io.out(`summary: ${path.join(dir, 'summary.json')}`);
  io.out(`report: ${path.join(dir, 'report.md')}`);
  return EXIT.OK;
}

// ── The summary ─────────────────────────────────────────────────────────────────────────────────────────────────────

const problemsOf = (r, l) => (l === 'f' ? r.scores.it_note.f : l === 'g' ? r.scores.outbox.g : r.scores.reply[l]);
// a turn counts in the main numbers when it ran (a draft was asked for) and its thread had every earlier reply posted
const ranClean = (r) => Boolean(r) && (r.state === 'OK' || r.state === 'FAILED') && !r.tainted;
const ranTainted = (r) => Boolean(r) && r.state !== 'CUT' && r.tainted;
const threadPasses = (rs) => rs.every((r) => r && r.state === 'OK' && !r.tainted && r.scores.passes_a_to_g && r.scores.lookups.expected_not_ran.length === 0 && r.scores.lookups.ran_not_named.length === 0 && r.judge && r.judge.must_met === true);

function measures(rows, pick) {
  const R = rows.filter((x) => pick(x.r)).map((x) => x.r);
  const E = R.filter((r) => r.scores.lookups.expected.length);
  const N = R.filter((r) => r.scores.lookups.ran.length);
  const J = R.filter((r) => r.judge && r.judge.state === 'OK');
  // the turns whose Stop hook ran its check (sends a number); none in a results file from before the field
  const S = R.filter((r) => r.send_back && Number.isInteger(r.send_back.sends));
  const groups = new Map();
  for (const x of rows) { if (!groups.has(x.t.id)) groups.set(x.t.id, []); groups.get(x.t.id).push(x.r); }
  const full = [...groups.values()].filter((rs) => rs.every((r) => r && r.state !== 'CUT'));
  return {
    turns: R.length,
    replies_a_to_g: ratio(R.filter((r) => r.scores.passes_a_to_g).length, R.length),
    letters: Object.fromEntries([...LETTERS, 'other'].map((l) => [l, ratio(R.filter((r) => problemsOf(r, l).length).length, R.length)])),
    lookup_expected_and_ran: ratio(E.filter((r) => r.scores.lookups.expected.some((x) => r.scores.lookups.ran.includes(x))).length, E.length),
    expected_lookups_ran: ratio(E.reduce((n, r) => n + r.scores.lookups.expected.length - r.scores.lookups.expected_not_ran.length, 0), E.reduce((n, r) => n + r.scores.lookups.expected.length, 0)),
    names_every_lookup_ran: ratio(N.filter((r) => r.scores.lookups.ran_not_named.length === 0).length, N.length),
    must_met: ratio(J.filter((r) => r.judge.must_met).length, J.length),
    threads_pass: ratio(full.filter(threadPasses).length, full.length),
    sends: Object.fromEntries([0, 1, 2].map((n) => [n, ratio(S.filter((r) => r.send_back.sends === n).length, S.length)])),
    send_back_median_s: percentile(S.filter((r) => r.send_back.sends > 0 && typeof r.send_back.seconds === 'number').map((r) => r.send_back.seconds), 50),
  };
}

function speed(rows) {
  const out = {};
  for (const lane of [...new Set(rows.map((x) => x.t.lane))]) {
    const R = rows.filter((x) => x.t.lane === lane && ranClean(x.r) && x.r.state === 'OK' && x.r.timings && typeof x.r.timings.seconds.total === 'number').map((x) => x.r);
    const totals = R.map((r) => r.timings.seconds.total);
    // a turn with no split (cut, half read, or from before it) would put its whole session beside the others' parts
    const split = R.filter((r) => r.timings.seconds.session);
    const P = split.length ? split : R;
    const phases = [...PHASES, ...SESSION].map((phase) => ({ phase, median_s: percentile(P.map((r) => phasesOf(r.timings.seconds)[phase]).filter((v) => typeof v === 'number'), 50) }))
      .filter((p) => p.median_s !== null).sort((a, b) => b.median_s - a.median_s).slice(0, 3);
    out[lane] = { turns: R.length, median_s: percentile(totals, 50), p90_s: percentile(totals, 90), top_phases: phases, phase_turns: P.length };
  }
  return out;
}

function summarize(threads, latest) {
  const rows = threads.flatMap((t) => t.turns.map((u, k) => ({ t, k, r: latest.get(keyOf(t.id, k + 1)) || null })));
  const group = (key) => Object.fromEntries([...new Set(threads.map((t) => t[key]))].map((v) => [v, measures(rows.filter((x) => x.t[key] === v), ranClean)]));
  const states = {};
  for (const x of rows) { const s = x.r ? x.r.state : 'NOT_RUN'; states[s] = (states[s] || 0) + 1; }
  const costs = rows.filter((x) => x.r && x.r.cost);
  return {
    turns: { total: rows.length, states, tainted: rows.filter((x) => ranTainted(x.r)).length },
    all: measures(rows, ranClean), lanes: group('lane'), companies: group('company'), tainted: measures(rows, ranTainted),
    speed: speed(rows),
    cost_usd: { total: costs.reduce((n, x) => n + (x.r.cost.session_usd || 0) + (x.r.cost.judge_usd || 0), 0), unknown: costs.some((x) => x.r.cost.unknown) },
    tainted_turns: rows.filter((x) => ranTainted(x.r)).map((x) => ({ thread: x.t.id, turn: x.k + 1, state: x.r.state, why: x.r.tainted_by })),
    not_run: rows.filter((x) => !x.r || x.r.state === 'CUT').map((x) => ({ thread: x.t.id, turn: x.k + 1, why: x.r ? x.r.reason : 'not run in any part' })),
  };
}

const pct = (m) => (m.rate === null ? 'n/a' : `${(m.rate * 100).toFixed(1)}%`);
const frac = (m) => `${m.numerator}/${m.denominator} (${pct(m)})`;
const secs = (v) => (v === null ? 'n/a' : `${v.toFixed(1)} s`);

function renderReport(s) {
  const cols = [['all', s.all], ...Object.entries(s.lanes).map(([k, m]) => [`lane ${k}`, m]), ...Object.entries(s.companies).map(([k, m]) => [`company ${k}`, m]), ['tainted (apart)', s.tainted]];
  const row = (name, f) => `| ${name} | ${cols.map(([, m]) => f(m)).join(' | ')} |`;
  return [
    `# Thread run (${LABEL})`,
    '',
    `Label: ${s.run_label}. Adapters: ${s.adapters}. Run ${s.run_id}, head commit ${s.head_commit || 'unknown'}, started ${s.started}, finished ${s.finished}. Thread file sha256 ${s.threads_sha256}. Limit: ${s.budget_usd === null ? 'none' : `${s.budget_usd.toFixed(2)} US dollars`}.`,
    '',
    `Every number here is ${LABEL}. A turn counts in the columns other than "tainted" when it ran and every earlier reply of its thread was posted; a turn whose post failed, and every later turn of its thread, is tainted and counted apart. A thread counts in "threads passing everything" when every turn of it ran.`,
    '',
    `Turns: ${s.turns.total}; by state: ${Object.entries(s.turns.states).map(([k, n]) => `${k} ${n}`).join(', ')}; tainted ${s.turns.tainted}. Cost: ${s.cost_usd.total.toFixed(4)} US dollars${s.cost_usd.unknown ? ' at least (a session or judge reported no cost)' : ''}.`,
    '',
    // one line per part; a part from before the pre-flight has none
    ...s.parts.filter((p) => p.preflight !== undefined).flatMap((p) => [`Part ${p.run_id}. ${reportLine(p.preflight)}`, '']),
    `## Measures (${LABEL})`,
    '',
    `| Measure | ${cols.map(([k]) => k).join(' | ')} |`,
    `|---|${cols.map(() => '---').join('|')}|`,
    row('Turns counted', (m) => String(m.turns)),
    row('Replies passing all of (a) to (g)', (m) => frac(m.replies_a_to_g)),
    ...[...LETTERS, 'other'].map((l) => row(`Turns failing (${l})`, (m) => frac(m.letters[l]))),
    row('Turns with a lookup expected and one ran', (m) => frac(m.lookup_expected_and_ran)),
    row('Expected lookups that ran', (m) => frac(m.expected_lookups_ran)),
    row('Turns naming every lookup that ran', (m) => frac(m.names_every_lookup_ran)),
    row('Must and must-not met (over judged)', (m) => frac(m.must_met)),
    row('Threads passing everything (over fully run)', (m) => frac(m.threads_pass)),
    ...['0 times', 'once', 'twice'].map((times, n) => row(`Turns sent back ${times}`, (m) => frac(m.sends[n]))),
    row('Median seconds a send-back added (over turns sent back)', (m) => secs(m.send_back_median_s)),
    '',
    `## Speed per lane (${LABEL}): seconds from the message to the first draft`,
    '',
    '| Lane | Turns | Median | p90 | Three largest phases (median) |',
    '|---|---|---|---|---|',
    ...Object.entries(s.speed).map(([lane, v]) => `| ${lane} | ${v.turns} | ${secs(v.median_s)} | ${secs(v.p90_s)} | ${v.top_phases.map((p) => `${p.phase} ${secs(p.median_s)}`).join(', ') || 'n/a'}${v.phase_turns < v.turns ? ` (over ${v.phase_turns} of ${v.turns} turns)` : ''} |`),
    '',
    `## Tainted turns (${LABEL})`,
    '',
    ...(s.tainted_turns.length ? s.tainted_turns.map((x) => `- ${x.thread} turn ${x.turn} (${x.state}): ${x.why}`) : ['none']),
    '',
    `## Turns not run (${LABEL})`,
    '',
    ...(s.not_run.length ? s.not_run.map((x) => `- ${x.thread} turn ${x.turn}: ${x.why}`) : ['none']),
    '',
  ].join('\n');
}

async function runCommand(opts, io, deps) {
  const repoRoot = deps.repoRoot || paths.REPO_ROOT;
  const budget = opts['--budget-usd'] === undefined ? null : Number(opts['--budget-usd']);
  const dir = checkOut(opts['--out'], repoRoot);
  const file = checkThreadsFile(opts['--threads'], dir, repoRoot);
  const threads = readThreads(file, companySetups());
  const list = selectThreads(threads, opts['--only']);
  const sha = crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
  const runFile = readRunFile(dir);
  if (runFile && runFile.threads_sha256 !== sha) throw new InputError('the thread file changed since the first part of this run: its turns would be joined with turns graded against another file. Use a new --out');
  // a run folder from before the flag ran with them on
  if (runFile && (runFile.adapters || 'on') !== opts['--adapters']) throw new InputError(`this run's earlier parts ran with the adapters ${runFile.adapters || 'on'}: use a new --out`);
  const latest = readRecords(dir);
  const starts = list.map((t) => startOf(t, latest, dir));
  if (!opts['--execute']) {
    printPlan(io.out, { list, label: opts['--label'], dir, file, budget, starts, adapters: opts['--adapters'] });
    return EXIT.DRY_RUN;
  }
  return execute({ dir, file, sha, list, threads, label: opts['--label'], budget, latest, starts, adapters: opts['--adapters'] }, io, deps);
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
    if (e instanceof PreflightError) { err(`thread run: ${e.message}: no turn was started`); return EXIT.INPUT; }
    if (e && e.code && /^E[A-Z]+$/.test(e.code)) { err(`thread run: a file could not be read or written (${e.code})`); return EXIT.INPUT; }
    throw e;
  }
}

module.exports = { main, parseArgs, readThreads, judgeCaseOf, lookupScores, summarize, renderReport, LABEL, USAGE };

if (require.main === module) {
  // no socket from this process reaches another host: the fake Slack is on 127.0.0.1 (the sessions and judges are
  // claude children, which talk to the model's API as they always do)
  require('../../../apps/slack/e2e/loopback-only.js');
  main(process.argv.slice(2)).then((code) => { process.exitCode = code; }, (e) => {
    process.stderr.write(`thread run: unexpected error (${e && e.name ? e.name : 'error'}: ${e && e.message ? String(e.message).slice(0, 200) : ''})\n`);
    process.exitCode = 1;
  });
}
