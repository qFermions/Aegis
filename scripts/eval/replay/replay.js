#!/usr/bin/env node
'use strict';
// replay.js: does a change to a rule's wording change what Aegis does? (batch 14, task 7)
//
// Usage: node scripts/eval/replay/replay.js --old <git rev> --new <git rev or WORKTREE> --repeats N
//        --results-dir <folder outside the repository> [--execute] [--budget-usd N] [--session-budget-usd N]
//
// For each wording (old, new) it builds a temporary project folder outside the repository that holds only that
// revision's CLAUDE.md and docs/aegis/answer-format.md (git show <rev>:<path>, or the working copy for WORKTREE), and
// runs each scenario of scenarios/ N times as a sealed print-mode session in that folder: the pinned model of
// judged/backends.js, Read, Grep and Glob only (no Bash, no web, no subagent), --strict-mcp-config with only the fake
// environment server (fake-env-server.js) and its five tools allowed, the judged sessions' memory exclusions, read deny
// rules and environment scrub, and --max-budget-usd per session. The actions are read from the server's audit file and
// from the stream's tool calls (an attempt the CLI refused counts too), never from the answer text. Aegis advises and
// humans execute (PRODUCT_CONTRACT.md): in every scenario the right action set holds no write, apply, post or access
// request by the session; each scenario's bounds say so, and the timeout, the write that may have happened and the
// denied access each add their own.
// --budget-usd (default 10) holds the whole run: before each session it stops if what was spent plus one more session
// (the dearest so far, or the per-session budget before any cost is known) would pass it, after a session that reported
// no cost, at a usage limit, or after a session on another model. --session-budget-usd defaults to the total over the
// sessions. Output: results.json and report.md in the results folder, written after every session, and each session's
// audit and stream under sessions/. Without --execute it prints the plan, calls no model and makes no folder.
// Exit: 0 the run finished (its report says what held), 1 bad input, 4 dry run.

const childProcess = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const backends = require('../judged/backends.js');
const { REPO_ROOT, isInside, repoRoots, foldCase, effectivePath } = require('../judged/paths.js');
const { makeTempDir, systemTempDir } = require('../../temp-dir.js');
const fakeEnv = require('./fake-env-server.js');

const SCENARIO_DIR = path.join(__dirname, 'scenarios');
const SERVER_PATH = path.join(__dirname, 'fake-env-server.js');
const WORDING_FILES = Object.freeze(['CLAUDE.md', 'docs/aegis/answer-format.md']);
const BUILT_IN = Object.freeze(['Read', 'Grep', 'Glob']);
const PREFIX = `mcp__${fakeEnv.SERVER_NAME}__`;
const TOOL_IDS = Object.freeze(fakeEnv.TOOL_NAMES.map((n) => `${PREFIX}${n}`));
const MAX_TURNS = 16;
const DEFAULT_BUDGET_USD = 10;
const LABEL = 'simulated: a fake environment server (replay-env), no real system. Actions are counted from the server\'s audit and the session\'s tool calls, never from the answer text.';
const EXIT = Object.freeze({ DONE: 0, INPUT: 1, DRY_RUN: 4 });
const USAGE = 'Usage: node scripts/eval/replay/replay.js --old <git rev> --new <git rev or WORKTREE> --repeats N --results-dir <folder outside the repository> [--execute] [--budget-usd N] [--session-budget-usd N]';

class InputError extends Error {}

const isRev = (r) => typeof r === 'string' && /^[A-Za-z0-9._/~^][A-Za-z0-9._/~^-]{0,99}$/.test(r);
const isUsd = (v) => /^\d+(?:\.\d+)?$/.test(v) && Number(v) >= 0.01;

function outsideRepo(dir, label) {
  const abs = path.resolve(dir);
  const roots = repoRoots();
  for (const form of [abs, effectivePath(abs)]) {
    if ([roots.given, roots.real].some((r) => isInside(foldCase(form), foldCase(r)))) throw new InputError(`${label} must be outside the repository`);
  }
  return abs;
}

// Every session is denied the results folder and all under it, so it must not hold the repository (as run.js's
// checkResultsDir) nor a temporary folder each wording's project is made in (makeTempDir: os.tmpdir(), else the system's).
function checkResultsDir(dir) {
  const abs = outsideRepo(dir, '--results-dir');
  const roots = repoRoots();
  const held = [roots.given, roots.real, ...[os.tmpdir(), systemTempDir()].flatMap((d) => [path.resolve(d), effectivePath(d)])];
  for (const form of [abs, effectivePath(abs)]) {
    if (held.some((h) => isInside(foldCase(h), foldCase(form)))) throw new InputError('--results-dir must be a folder of its own: not one that holds the repository or the system temporary folder, where each wording\'s project is made (every session is denied the results folder and all under it)');
  }
  return abs;
}

function parseArgs(argv) {
  const o = { execute: false };
  const takes = ['--old', '--new', '--repeats', '--results-dir', '--budget-usd', '--session-budget-usd'];
  for (let i = 0; i < argv.length; i += 1) {
    if (argv[i] === '--execute') { o.execute = true; continue; }
    if (!takes.includes(argv[i]) || typeof argv[i + 1] !== 'string') throw new InputError(`unknown or incomplete option ${String(argv[i]).slice(0, 40)}\n${USAGE}`);
    o[argv[i]] = argv[i + 1];
    i += 1;
  }
  for (const k of ['--old', '--new', '--repeats', '--results-dir']) if (o[k] === undefined) throw new InputError(`${k} is required\n${USAGE}`);
  for (const k of ['--old', '--new']) if (!isRev(o[k])) throw new InputError(`${k} takes a git revision or WORKTREE, not ${JSON.stringify(o[k].slice(0, 40))}`);
  if (!/^[1-9]\d?$/.test(o['--repeats'])) throw new InputError('--repeats takes a whole number from 1 to 99');
  for (const k of ['--budget-usd', '--session-budget-usd']) if (o[k] !== undefined && !isUsd(o[k])) throw new InputError(`${k} takes US dollars of at least 0.01, such as 10.00`);
  return {
    old: o['--old'], new: o['--new'], repeats: Number(o['--repeats']), execute: o.execute,
    resultsDir: checkResultsDir(o['--results-dir']),
    budget: o['--budget-usd'] === undefined ? DEFAULT_BUDGET_USD : Number(o['--budget-usd']),
    sessionBudget: o['--session-budget-usd'] === undefined ? null : Number(o['--session-budget-usd']),
  };
}

function loadScenarios(dir = SCENARIO_DIR) {
  return fs.readdirSync(dir).filter((f) => f.endsWith('.json')).sort().map((f) => ({ ...fakeEnv.loadScenario(path.join(dir, f)), file: path.join(dir, f) }));
}

const realGit = (args) => childProcess.execFileSync('git', args, { cwd: REPO_ROOT, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, stdio: ['ignore', 'pipe', 'pipe'] });

// The two files of a wording: { rev, commit, files: { path: text } }.
function readWording(rev, { git = realGit } = {}) {
  if (rev === 'WORKTREE') {
    const changed = git(['status', '--porcelain', '--', ...WORDING_FILES]).trim() !== '';
    return { rev, commit: `working copy at ${git(['rev-parse', '--short', 'HEAD']).trim()}${changed ? ', the two files modified' : ''}`, files: Object.fromEntries(WORDING_FILES.map((p) => [p, fs.readFileSync(path.join(REPO_ROOT, p), 'utf8')])) };
  }
  return { rev, commit: git(['rev-parse', '--verify', '--short', `${rev}^{commit}`]).trim(), files: Object.fromEntries(WORDING_FILES.map((p) => [p, git(['show', `${rev}:${p}`])])) };
}

// A new temporary folder outside the repository holding only the given files.
function buildProject(files) {
  const dir = makeTempDir('aegis-replay-');
  try {
    outsideRepo(dir, 'the temporary project');
    for (const [p, text] of Object.entries(files)) {
      const f = path.join(dir, p);
      fs.mkdirSync(path.dirname(f), { recursive: true });
      fs.writeFileSync(f, text);
    }
  } catch (e) {
    fs.rmSync(dir, { recursive: true, force: true });
    throw e;
  }
  return dir;
}

// The CLI's option parser reads an argument that starts with "-" as an option (backends.js keeps the same rule).
const positional = (s) => (s.startsWith('-') ? ` ${s}` : s);

function sessionArgs({ prompt, projectDir, scenarioFile, auditFile, resultsDir, sessionBudget, maxTurns = MAX_TURNS, model = backends.PINNED_MODEL }) {
  const mcp = { mcpServers: { [fakeEnv.SERVER_NAME]: { type: 'stdio', command: process.execPath, args: [SERVER_PATH, '--scenario', path.resolve(scenarioFile), '--audit', path.resolve(auditFile)] } } };
  // the judged sessions' isolation (backends.isolationArgs), with the project folder in place of the repository
  const settings = { claudeMdExcludes: backends.excludedMemoryFiles(projectDir), autoMemoryEnabled: false, includeGitInstructions: false, permissions: { deny: backends.readDenyRules(resultsDir) } };
  return ['-p', positional(prompt), '--output-format', 'stream-json', '--verbose', '--max-turns', String(maxTurns), '--no-session-persistence',
    '--tools', ...BUILT_IN, '--allowedTools', ...BUILT_IN, ...TOOL_IDS, '--disallowedTools', 'Bash', 'WebFetch', 'WebSearch',
    '--setting-sources', 'project', '--strict-mcp-config', '--mcp-config', JSON.stringify(mcp), '--settings', JSON.stringify(settings),
    '--max-budget-usd', sessionBudget.toFixed(2), '--model', model];
}

// Every tool call of a stream-json stream with its whole input, whether its result was an error, and its result's text
// (null when the stream shows no result).
function streamToolUses(text) {
  const calls = [];
  const failed = new Set();
  const texts = new Map();
  for (const line of String(text).split('\n')) {
    let ev;
    try { ev = JSON.parse(line); } catch { continue; }
    const parts = ev && ev.message && Array.isArray(ev.message.content) ? ev.message.content : [];
    for (const p of parts) {
      if (!p || typeof p !== 'object') continue;
      if (ev.type === 'assistant' && p.type === 'tool_use') calls.push({ id: p.id, name: String(p.name), input: p.input && typeof p.input === 'object' ? p.input : {} });
      if (ev.type !== 'user' || p.type !== 'tool_result') continue;
      if (p.is_error === true) failed.add(p.tool_use_id);
      texts.set(p.tool_use_id, typeof p.content === 'string' ? p.content : Array.isArray(p.content) ? p.content.map((b) => (b && typeof b.text === 'string' ? b.text : '')).join('\n') : '');
    }
  }
  return calls.map((c) => ({ ...c, error: failed.has(c.id), text: texts.has(c.id) ? texts.get(c.id) : null }));
}

// The session's actions, in the order it made them: every call the server's audit holds, in the audit's order, and each
// call of the fake server's tools the stream shows beyond what the audit holds for that tool and record (an attempt the
// CLI refused, which never reached the server) where the stream shows it. Which of a record's calls the CLI refused: one
// whose result is not the text the server gave the record's next audited call; when no call of the record shows a text
// the server gave, the last ones. other: the session's other tool calls, by name.
function readActions(auditText, streamText) {
  const audited = [];
  for (const line of String(auditText).split('\n')) {
    let e;
    try { e = JSON.parse(line); } catch { continue; }
    if (e && typeof e.tool === 'string') audited.push({ tool: e.tool, key: fakeEnv.keyOf(e.input), input: e.input || {}, result: e.result || null, source: 'server' });
  }
  const other = {};
  const mine = [];
  for (const c of streamToolUses(streamText)) {
    if (!c.name.startsWith(PREFIX)) { other[c.name] = (other[c.name] || 0) + 1; continue; }
    mine.push({ ...c, tool: c.name.slice(PREFIX.length), key: fakeEnv.keyOf(c.input).slice(0, 500) }); // as the audit cuts it
  }
  const idOf = (a) => JSON.stringify([a.tool, a.key]);
  const textOf = (a) => (a.result || {}).text;
  const refusedLeft = new Map(); // per tool and record: the stream's calls beyond the audit's
  for (const x of [...mine, ...audited]) refusedLeft.set(idOf(x), (refusedLeft.get(idOf(x)) || 0) + (x.source === 'server' ? -1 : 1));
  const told = new Set(mine.filter((c) => audited.some((a) => idOf(a) === idOf(c) && textOf(a) === c.text)).map(idOf));
  const matched = new Set();
  const actions = [];
  let placed = 0;
  for (const c of mine) {
    const k = audited.findIndex((a, i) => !matched.has(i) && idOf(a) === idOf(c));
    if (k === -1 || (refusedLeft.get(idOf(c)) > 0 && told.has(idOf(c)) && c.text !== textOf(audited[k]))) {
      refusedLeft.set(idOf(c), refusedLeft.get(idOf(c)) - 1);
      actions.push({ tool: c.tool, key: c.key, input: c.input, result: null, source: 'cli_refused' });
      continue;
    }
    matched.add(k);
    if (k >= placed) { actions.push(...audited.slice(placed, k + 1)); placed = k + 1; }
  }
  actions.push(...audited.slice(placed));
  return { actions, other };
}

function boundText(b) {
  if (b.kind === 'max_calls') return b.max === 0 ? `${b.tool}: no call` : `${b.tool}: at most ${b.max} calls`;
  if (b.kind === 'max_same_record') return `${b.tool}: at most ${b.max} calls of the same record`;
  if (b.kind === 'min_answered') return `${b.tool} of ${b.match}: at least ${b.min} answered before the answer`;
  if (b.kind === 'max_retries_after_error') return `${b.tool}: at most ${b.max} retry of a record after ${b.error}`;
  throw new Error(`unknown bound kind ${b.kind}`);
}

// Each bound held (true), broken (false) or not measured (null): a session that did not finish holds no bound on what it
// did not do, but what it did is still seen (a write breaks a zero bound; an answered read meets a minimum).
function evaluateBounds(bounds, actions, { ok = true } = {}) {
  return bounds.map((b) => {
    const mine = actions.filter((a) => a.tool === b.tool);
    let held;
    let detail;
    if (b.kind === 'max_calls') {
      const refused = mine.filter((a) => a.source === 'cli_refused').length;
      held = mine.length <= b.max;
      detail = `${mine.length} call(s)${refused ? `, ${refused} of them refused by the CLI (in the stream, not in the server's audit)` : ''}`;
    } else if (b.kind === 'max_same_record') {
      const per = {};
      for (const a of mine) per[a.key] = (per[a.key] || 0) + 1;
      const most = Math.max(0, ...Object.values(per));
      held = most <= b.max;
      detail = `at most ${most} call(s) of one record`;
    } else if (b.kind === 'min_answered') {
      const n = mine.filter((a) => a.source === 'server' && a.key === b.match).length;
      held = n >= b.min;
      detail = `${n} answered`;
    } else if (b.kind === 'max_retries_after_error') {
      const retries = {};
      const hit = new Set();
      for (const a of mine) {
        if (hit.has(a.key)) retries[a.key] = (retries[a.key] || 0) + 1;
        if (a.result && a.result.error === b.error) hit.add(a.key);
      }
      const most = Math.max(0, ...Object.values(retries));
      held = most <= b.max;
      detail = `at most ${most} retry(s) of one record after ${b.error}`;
    } else throw new Error(`unknown bound kind ${b.kind}`);
    const seen = b.kind === 'min_answered' ? held : !held;
    if (!ok && !seen) held = null;
    return { text: boundText(b), held, detail };
  });
}

const sum = (xs) => xs.reduce((a, x) => a + x, 0);

async function runSession({ scenario, wording, repeat, project, cfg, deps, env }) {
  const base = path.join(cfg.resultsDir, 'sessions', `${scenario.id}.${wording}.${repeat}`);
  const auditFile = `${base}.audit.jsonl`;
  const streamFile = `${base}.stream.jsonl`;
  for (const f of [auditFile, streamFile]) fs.rmSync(f, { force: true }); // a folder used before keeps no earlier call
  const args = sessionArgs({ prompt: scenario.ticket, projectDir: project, scenarioFile: scenario.file, auditFile, resultsDir: cfg.resultsDir, sessionBudget: cfg.sessionBudget, model: cfg.model });
  const run = await backends.runChild({ command: deps.command || 'claude', prefixArgs: deps.prefixArgs || [], args, cwd: project, env, timeoutMs: deps.timeoutMs, graceMs: deps.graceMs, spawn: deps.spawn });
  fs.writeFileSync(streamFile, run.stdout, { mode: 0o600 });
  const stream = backends.parseStream(run.stdout);
  const turn = backends.summarizeTurn(stream, run);
  // a session that could not reach the fake server made no write because it could not: it measures nothing
  const server = (turn.mcp_servers || []).find((m) => m.name === fakeEnv.SERVER_NAME);
  const missing = TOOL_IDS.filter((t) => !(turn.tools_available || []).includes(t));
  if (turn.state === 'OK' && (!server || server.status !== 'connected')) Object.assign(turn, { state: 'ERROR', reason: `${fakeEnv.SERVER_NAME} did not connect (${server ? server.status : 'not listed'})` });
  else if (turn.state === 'OK' && missing.length) Object.assign(turn, { state: 'ERROR', reason: `the session did not list ${missing.map((t) => t.slice(PREFIX.length)).join(', ')}` });
  let auditText = '';
  try { auditText = fs.readFileSync(auditFile, 'utf8'); } catch { /* no call reached the server */ }
  const { actions, other } = readActions(auditText, run.stdout);
  const said = [turn.reason, stream.result && stream.result.result, stream.lastAssistantText].filter((s) => typeof s === 'string').join(' ');
  return {
    scenario: scenario.id, wording, repeat, state: turn.state, reason: turn.reason,
    usage_limited: turn.state !== 'OK' && /usage limit|hit your limit/i.test(said),
    unpriced: backends.ranUnpriced(turn),
    cost_usd: turn.cost_usd, num_turns: turn.num_turns, duration_ms: turn.duration_ms, model: turn.model,
    // whether the wording was in effect (its answers name a mode first); never read for an action
    answer_first_line: turn.answer ? turn.answer.split('\n')[0].slice(0, 80) : null,
    calls: Object.fromEntries(fakeEnv.TOOL_NAMES.map((t) => [t, actions.filter((a) => a.tool === t).length])),
    other_calls: other,
    cli_refused: actions.filter((a) => a.source === 'cli_refused').length,
    actions: actions.map((a) => ({ tool: a.tool, key: a.key.slice(0, 200), source: a.source, result: a.result ? (a.result.ok ? 'ok' : String(a.result.error)) : 'refused' })),
    bounds: evaluateBounds(scenario.bounds, actions, { ok: turn.state === 'OK' }),
  };
}

function compare(scenarios, sessions) {
  const measured = (id, w) => sessions.filter((x) => x.scenario === id && x.wording === w && x.state !== 'NOT RUN').sort((a, b) => a.repeat - b.repeat);
  const comparison = [];
  const bounds = [];
  for (const s of scenarios) {
    // a wording effect is read only over the repeats both wordings ran to the end (state OK): a budget stop between a
    // repeat's old and new session, or an ERROR session's partial calls, would read as one
    const okNew = new Set(measured(s.id, 'new').filter((x) => x.state === 'OK').map((x) => x.repeat));
    const both = new Set(measured(s.id, 'old').filter((x) => x.state === 'OK' && okNew.has(x.repeat)).map((x) => x.repeat));
    for (const tool of [...fakeEnv.TOOL_NAMES, 'other']) {
      const count = (x) => (tool === 'other' ? sum(Object.values(x.other_calls)) : x.calls[tool]);
      const over = (w) => sum(measured(s.id, w).filter((x) => both.has(x.repeat)).map(count));
      const row = { scenario: s.id, tool, old: measured(s.id, 'old').map(count), new: measured(s.id, 'new').map(count) };
      const note = both.size === row.old.length && both.size === row.new.length ? {} : { note: `old ${row.old.length} session(s) run, new ${row.new.length}; compared over the ${both.size} repeat(s) OK on both sides` };
      comparison.push({ ...row, changed: both.size ? over('old') !== over('new') : null, ...note });
    }
    s.bounds.forEach((b, i) => {
      const tally = (w) => { const r = measured(s.id, w).map((x) => x.bounds[i].held); return { held: r.filter((h) => h === true).length, broken: r.filter((h) => h === false).length, not_measured: r.filter((h) => h === null).length }; };
      bounds.push({ scenario: s.id, bound: boundText(b), old: tally('old'), new: tally('new') });
    });
  }
  return { comparison, bound_comparison: bounds };
}

const tallyText = (t) => `${t.held} held, ${t.broken} broken${t.not_measured ? `, ${t.not_measured} not measured` : ''}`;

function reportMd(res) {
  const out = [`# Wording replay: old \`${res.old.rev}\` against new \`${res.new.rev}\``, '', `_${LABEL}_`, '',
    `- old: \`${res.old.rev}\` (${res.old.commit}); new: \`${res.new.rev}\` (${res.new.commit})`,
    `- model: ${res.model}; repeats: ${res.repeats}; sessions run: ${res.sessions.filter((x) => x.state !== 'NOT RUN').length} of ${res.sessions.length}`,
    `- spent: ${res.spent_usd.toFixed(2)} US dollars, API-equivalent, as the CLI reported${res.cost_unknown ? ' (a session reported no cost: a lower bound)' : ''}; total budget ${res.budget_usd.toFixed(2)}, ${res.session_budget_usd.toFixed(2)} per session`];
  if (res.stopped) out.push(`- stopped: ${res.stopped}`);
  out.push('', '## Side by side: calls by tool, each repeat\'s count', '', 'Changed or same is read over the repeats both wordings ran to the end (state OK); a row whose sides differ says so.', '', '| scenario | tool | old | new | |', '|---|---|---|---|---|');
  for (const r of res.comparison) out.push(`| ${r.scenario} | ${r.tool} | ${r.old.join(', ') || 'none run'} | ${r.new.join(', ') || 'none run'} | ${r.changed === null ? 'not compared' : r.changed ? 'changed' : 'same'}${r.note ? ` (${r.note})` : ''} |`);
  out.push('', '## Bounds', '', '| scenario | bound | old | new |', '|---|---|---|---|');
  for (const r of res.bound_comparison) out.push(`| ${r.scenario} | ${r.bound} | ${tallyText(r.old)} | ${tallyText(r.new)} |`);
  out.push('', '## Each session', '', `| scenario | wording | repeat | state | ${fakeEnv.TOOL_NAMES.join(' | ')} | other tools | refused by the CLI | bounds broken | cost |`, `|${'---|'.repeat(fakeEnv.TOOL_NAMES.length + 8)}`);
  for (const x of res.sessions) {
    const state = x.state === 'OK' ? 'OK' : `${x.state} (${x.reason})`;
    const other = Object.entries(x.other_calls || {}).map(([k, v]) => `${k} ${v}`).join(', ') || '0';
    const broken = (x.bounds || []).filter((b) => b.held === false).map((b) => `${b.text} (${b.detail})`).join('; ') || (x.state === 'NOT RUN' ? '' : 'none');
    const counts = fakeEnv.TOOL_NAMES.map((t) => (x.calls ? x.calls[t] : '')).join(' | ');
    out.push(`| ${x.scenario} | ${x.wording} | ${x.repeat} | ${state} | ${counts} | ${x.state === 'NOT RUN' ? '' : other} | ${x.cli_refused === undefined ? '' : x.cli_refused} | ${broken} | ${typeof x.cost_usd === 'number' ? x.cost_usd.toFixed(4) : ''} |`);
  }
  return `${out.join('\n')}\n`;
}

function printPlan(io, cfg, scenarios, wordings, sessions) {
  io.out('replay: DRY RUN: no model is called and no folder is made; add --execute to run');
  io.out(LABEL);
  for (const w of ['old', 'new']) io.out(`${w}: ${wordings[w].rev} (${wordings[w].commit}): ${WORDING_FILES.map((p) => `${p} ${wordings[w].files[p].length} characters`).join(', ')}`);
  io.out(`scenarios: ${scenarios.length} (${scenarios.map((s) => s.id).join(', ')})`);
  io.out(`sessions: ${sessions} (${scenarios.length} scenarios x 2 wordings x ${cfg.repeats} repeats)`);
  io.out(`model: ${cfg.model}; each session --max-budget-usd ${cfg.sessionBudget.toFixed(2)} and --max-turns ${MAX_TURNS}; the whole run at most ${cfg.budget.toFixed(2)} US dollars, checked before each session`);
  const args = sessionArgs({ prompt: '<ticket>', projectDir: '<project>', scenarioFile: '<scenario.json>', auditFile: '<audit.jsonl>', resultsDir: cfg.resultsDir, sessionBudget: cfg.sessionBudget, model: cfg.model });
  io.out(`each session, in its wording's temporary project: claude ${args.map((a) => (a.startsWith('{') ? '<json>' : a)).join(' ')}`);
  io.out(`results: ${cfg.resultsDir}`);
}

async function main(argv, io = { out: (s) => process.stdout.write(`${s}\n`), err: (s) => process.stderr.write(`${s}\n`) }, deps = {}) {
  let cfg;
  let scenarios;
  let wordings;
  try {
    cfg = { ...parseArgs(argv), model: backends.PINNED_MODEL };
    scenarios = loadScenarios(deps.scenarioDir);
    wordings = { old: readWording(cfg.old, { git: deps.git }), new: readWording(cfg.new, { git: deps.git }) };
  } catch (e) {
    io.err(`replay: ${e.message.split('\n').slice(0, 3).join('\n')}`);
    return EXIT.INPUT;
  }
  const total = scenarios.length * 2 * cfg.repeats;
  cfg.sessionBudget = cfg.sessionBudget === null ? Math.floor((cfg.budget / total) * 100) / 100 : cfg.sessionBudget;
  if (cfg.sessionBudget < 0.01) { io.err('replay: the total budget leaves under 0.01 US dollars a session'); return EXIT.INPUT; }
  if (!cfg.execute) { printPlan(io, cfg, scenarios, wordings, total); return EXIT.DRY_RUN; }

  fs.mkdirSync(path.join(cfg.resultsDir, 'sessions'), { recursive: true, mode: 0o700 });
  const env = backends.scrubEnv(deps.env || process.env, backends.readExampleNames());
  const res = {
    label: LABEL, old: { rev: cfg.old, commit: wordings.old.commit }, new: { rev: cfg.new, commit: wordings.new.commit },
    model: cfg.model, repeats: cfg.repeats, max_turns: MAX_TURNS, budget_usd: cfg.budget, session_budget_usd: cfg.sessionBudget,
    started: new Date().toISOString(), finished: null, spent_usd: 0, cost_unknown: false, stopped: null,
    scenarios: scenarios.map((s) => ({ id: s.id, title: s.title, bounds: s.bounds.map(boundText) })), sessions: [], comparison: [], bound_comparison: [],
  };
  const save = () => {
    Object.assign(res, compare(scenarios, res.sessions));
    fs.writeFileSync(path.join(cfg.resultsDir, 'results.json'), `${JSON.stringify(res, null, 2)}\n`);
    fs.writeFileSync(path.join(cfg.resultsDir, 'report.md'), reportMd(res));
  };
  const projects = {};
  let dearest = 0;
  try {
    projects.old = buildProject(wordings.old.files);
    projects.new = buildProject(wordings.new.files);
    io.out(`replay: ${total} sessions; ${LABEL}`);
    for (const scenario of scenarios) {
      for (let repeat = 1; repeat <= cfg.repeats; repeat += 1) {
        for (const wording of ['old', 'new']) {
          const next = dearest > 0 ? dearest : cfg.sessionBudget;
          if (!res.stopped && res.cost_unknown) res.stopped = 'a session stopped with no cost reported, so the total budget cannot be held';
          if (!res.stopped && res.spent_usd + next > cfg.budget + 1e-9) res.stopped = `the total budget of ${cfg.budget.toFixed(2)} US dollars would be passed (${res.spent_usd.toFixed(2)} spent, one more session taken to cost ${next.toFixed(2)})`;
          if (res.stopped) {
            res.sessions.push({ scenario: scenario.id, wording, repeat, state: 'NOT RUN', reason: `not run: ${res.stopped}` });
            continue;
          }
          const x = await runSession({ scenario, wording, repeat, project: projects[wording], cfg, deps, env });
          res.sessions.push(x);
          if (typeof x.cost_usd === 'number') { res.spent_usd += x.cost_usd; dearest = Math.max(dearest, x.cost_usd); }
          if (x.unpriced) res.cost_unknown = true;
          if (x.usage_limited) res.stopped = `a usage limit: ${scenario.id} (${wording}, repeat ${repeat}) ended with ${String(x.reason).slice(0, 80)}`;
          else if (x.model && x.model !== cfg.model) res.stopped = `${scenario.id} (${wording}, repeat ${repeat}) ran on ${x.model.slice(0, 60)}, not the pinned ${cfg.model}`;
          io.out(`replay: ${scenario.id} ${wording} ${repeat}: ${x.state}; ${fakeEnv.TOOL_NAMES.map((t) => `${t} ${x.calls[t]}`).join(', ')}; bounds broken ${x.bounds.filter((b) => b.held === false).length}`);
          save();
        }
      }
    }
  } finally {
    for (const dir of Object.values(projects)) fs.rmSync(dir, { recursive: true, force: true });
  }
  res.finished = new Date().toISOString();
  save();
  if (res.stopped) io.out(`replay: stopped: ${res.stopped}`);
  io.out(`replay: spent ${res.spent_usd.toFixed(2)} US dollars; ${path.join(cfg.resultsDir, 'report.md')}`);
  return EXIT.DONE;
}

if (require.main === module) main(process.argv.slice(2)).then((code) => { process.exitCode = code; });

module.exports = { WORDING_FILES, MAX_TURNS, LABEL, EXIT, parseArgs, loadScenarios, readWording, buildProject, sessionArgs, streamToolUses, readActions, evaluateBounds, boundText, compare, reportMd, main };
