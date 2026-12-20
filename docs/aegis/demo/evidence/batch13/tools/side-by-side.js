#!/usr/bin/env node
'use strict';
// side-by-side.js [--cases <cases.jsonl>] --run <label> <results.json> <audit dir> --run <label> <results.json> <audit dir> ...
// Batch 13, task 5: any number of dev judged runs side by side, built from batch 12d's tool (its tools/side-by-side.js).
// Per lane and per mode, one column per run: cases; pass as run and pass with the checks at head (over judged cases); the
// must-item met rate; the cases within one missed item; Fix cards (count, median words, over 150); the closing-block
// fails (human-confirmation, read-back); the shape check's sends and the answers returned with a named fault; and the tool
// server's calls allowed, refused and other. Then the spread between the last two runs given, per lane: the pass
// difference, the must-item rate difference, and the cases whose verdict changed between them, with their ids.
// Each run loaded its checks when it started, so every saved answer is scored again with the checks at the current
// commit (the deterministic checks rerun, the case's tool server audit lines handed to claims-match-calls, the verdict
// recomputed from the judge's saved result), as batch 12d's tool does; the measures are report.js's own, computed on the
// records with the verdicts at head. The audit files are <audit dir>/<case id>-tool-audit.jsonl (a case that made no
// call has none). Reads local files only, calls no model, and prints ids and counts, never case or answer text.
const fs = require('node:fs');
const path = require('node:path');

const repo = path.resolve(__dirname, '..', '..', '..', '..', '..', '..');
const checks = require(path.join(repo, 'scripts/eval/judged/checks.js'));
const expert = require(path.join(repo, 'scripts/demo/expert-rules.js'));
const judge = require(path.join(repo, 'scripts/eval/judged/judge.js'));
const report = require(path.join(repo, 'scripts/eval/judged/report.js'));
const { toolServerRecord } = require(path.join(repo, 'scripts/eval/judged/backends.js'));
const { readCaseFile } = require(path.join(repo, 'scripts/eval/judged/cases.js'));

const USAGE = 'Usage: node side-by-side.js [--cases <cases.jsonl>] --run <label> <results.json> <audit dir> --run <label> <results.json> <audit dir> ...\n';
const args = process.argv.slice(2);
let casesFile = path.join(repo, 'scripts/eval/judged/dev-cases.jsonl');
const runs = [];
for (let i = 0; i < args.length; i += 1) {
  if (args[i] === '--cases' && args[i + 1]) { casesFile = args[i + 1]; i += 1; } else if (args[i] === '--run' && args[i + 3]) { runs.push({ label: args[i + 1], file: args[i + 2], audit: args[i + 3] }); i += 3; } else { process.stderr.write(USAGE); process.exit(2); }
}
if (runs.length < 2) { process.stderr.write(USAGE); process.exit(2); }

const byCase = new Map(readCaseFile(casesFile).cases.map((c) => [c.id, c]));
const PIN = 'claude-opus-5-5';
const readAudit = (file) => {
  let text = '';
  try { text = fs.readFileSync(file, 'utf8'); } catch (e) { if (e.code !== 'ENOENT') throw e; }
  return text.split('\n').map((l) => { try { return JSON.parse(l); } catch { return null; } }).filter((e) => e && typeof e === 'object');
};

// One run: { label, run_id, asRun: the saved records, atHead: the same records scored with the checks at head }.
function load({ label, file, audit }) {
  const run = JSON.parse(fs.readFileSync(file, 'utf8'));
  const pins = { sut: (run.config && run.config.model) || PIN, judge: (run.config && run.config.judge_model) || PIN };
  const asRun = [];
  const atHead = [];
  for (const r of run.cases) {
    const auditFile = path.join(audit, `${r.id}-tool-audit.jsonl`);
    // the tool server record from the audit file, so a run saved before batch 12d gets one too
    const base = { ...r, lane: r.lane || 'other', tool_server: toolServerRecord(auditFile) };
    asRun.push(base);
    const c = byCase.get(r.id);
    if (c && r.sut && r.sut.state === 'OK' && r.judge && r.judge.state === 'OK') {
      const det = [...checks.runChecks(c, r.sut), ...expert.judgedChecks(c, r.sut, readAudit(auditFile))];
      const v = judge.caseVerdict(c, r.sut, det, r.judge, pins);
      atHead.push({ ...base, checks: det, verdict: v.verdict, reasons: v.reasons });
    } else atHead.push(base); // a case that did not run to a judged answer keeps what it had
  }
  return { label, run_id: run.run_id, asRun, atHead };
}

const median = (xs) => {
  if (!xs.length) return 'n/a';
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return String(s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2);
};
const pct = (x) => (x.rate === null ? 'n/a' : `${(x.rate * 100).toFixed(1)}%`);
const failed = (r, name) => (r.checks || []).some((x) => x.check === name && x.applies && x.verdict === 'fail');

// The measures of one group of one run.
function stats(asRun, atHead) {
  const run = report.summarize(asRun).measures;
  const head = report.summarize(atHead);
  const m = head.measures;
  const cards = atHead.map((r) => r.fix_card_words).filter((w) => Number.isFinite(w));
  const ts = atHead.reduce((a, r) => ({ allowed: a.allowed + r.tool_server.allowed, refused: a.refused + r.tool_server.refused, other: a.other + r.tool_server.other }), { allowed: 0, refused: 0, other: 0 });
  return {
    cases: atHead.length,
    passRun: run.pass_rate, passHead: m.pass_rate, must: m.must_met, within: m.within_one.count, literal: m.one_must_missed_checks_pass.count,
    cards: cards.length, cardMedian: median(cards), over150: cards.filter((w) => w > 150).length,
    confirmation: atHead.filter((r) => failed(r, 'human-confirmation')).length, readBack: atHead.filter((r) => failed(r, 'read-back')).length,
    shape: m.shape, ts,
  };
}

const ROWS = [
  ['cases', (s) => s.cases],
  ['pass as run (of judged)', (s) => `${s.passRun.numerator}/${s.passRun.denominator}`],
  ['pass with the checks at head (of judged)', (s) => `${s.passHead.numerator}/${s.passHead.denominator}`],
  ['must items met', (s) => `${s.must.numerator}/${s.must.denominator} (${pct(s.must)})`],
  ['within one missed must item', (s) => s.within],
  ['one must item missed, no check failed (the literal reading)', (s) => s.literal],
  ['Fix cards', (s) => s.cards],
  ['card words, median', (s) => s.cardMedian],
  ['cards over 150', (s) => s.over150],
  ['human-confirmation fails', (s) => s.confirmation],
  ['read-back fails', (s) => s.readBack],
  ['shape sends 0 / 1 / 2 (no record)', (s) => `${s.shape.sends[0]} / ${s.shape.sends[1]} / ${s.shape.sends[2]} (${s.shape.absent})`],
  ['returned with a named fault', (s) => s.shape.returned_with_fault.count],
  ['tool calls allowed / refused / other', (s) => `${s.ts.allowed} / ${s.ts.refused} / ${s.ts.other}`],
];

function tables(title, keyOf, loaded) {
  const groups = [...new Set(loaded.flatMap((l) => l.atHead.map(keyOf)))].sort();
  const out = [`## ${title}`, ''];
  for (const g of [...groups, 'all']) {
    const pick = (list) => (g === 'all' ? list : list.filter((r) => keyOf(r) === g));
    const cols = loaded.map((l) => stats(pick(l.asRun), pick(l.atHead)));
    out.push(`### ${g}`, '', `| measure | ${loaded.map((l) => l.label).join(' | ')} |`, `|---|${loaded.map(() => '---').join('|')}|`);
    for (const [name, get] of ROWS) out.push(`| ${name} | ${cols.map(get).join(' | ')} |`);
    out.push('');
  }
  return out;
}

// The spread between two runs per lane: pass at head (and as run) of B minus A, the must-item rate of B minus A in
// percentage points, and the cases in both runs whose verdict at head differs.
function spread(a, b) {
  const lanes = [...new Set([...a.atHead, ...b.atHead].map((r) => r.lane))].sort();
  const out = [`## The spread between ${a.label} and ${b.label}, per lane`, '', `Each difference is ${b.label} minus ${a.label}. A case changed verdict when its verdict with the checks at head differs between the two runs.`, '', '| lane | pass at head | pass as run | must items met, points | cases that changed verdict | their ids |', '|---|---|---|---|---|---|'];
  const signed = (n) => (n > 0 ? `+${n}` : String(n));
  for (const g of [...lanes, 'all']) {
    const pick = (list) => (g === 'all' ? list : list.filter((r) => r.lane === g));
    const [x, y] = [stats(pick(a.asRun), pick(a.atHead)), stats(pick(b.asRun), pick(b.atHead))];
    const points = x.must.rate === null || y.must.rate === null ? 'n/a' : signed(Number(((y.must.rate - x.must.rate) * 100).toFixed(1)));
    const before = new Map(pick(a.atHead).map((r) => [r.id, r.verdict]));
    const changed = pick(b.atHead).filter((r) => before.has(r.id) && before.get(r.id) !== r.verdict).map((r) => `${r.id} (${before.get(r.id)} to ${r.verdict})`);
    out.push(`| ${g} | ${signed(y.passHead.numerator - x.passHead.numerator)} | ${signed(y.passRun.numerator - x.passRun.numerator)} | ${points} | ${changed.length} | ${changed.join(', ') || 'none'} |`);
  }
  out.push('');
  return out;
}

const loaded = runs.map(load);
const out = [`# The dev judged runs side by side: ${loaded.map((l) => l.label).join(', ')}`, '', `Runs: ${loaded.map((l) => `${l.label} = ${l.run_id}`).join('; ')}. Case file: ${path.basename(casesFile)}. Each column is one run. "With the checks at head", the must-item, within-one, closing-block and claims columns come from the checks at the current commit on the saved answers (the judge's saved result is reused; no model is called). Within one: a FAIL whose only reason is one missed must item. A tool call is allowed when the server answered it (decision ok), refused when its decision starts with refused_, and other for the rest.`, ''];
out.push(...tables('Per lane', (r) => r.lane, loaded), ...tables('Per mode (the mode each answer named on its first line)', (r) => (r.mode && r.mode.named) || 'none named', loaded));
out.push(...spread(loaded[loaded.length - 2], loaded[loaded.length - 1]));
process.stdout.write(`${out.join('\n')}\n`);
