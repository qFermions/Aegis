#!/usr/bin/env node
'use strict';
// compare.js: retrieval runs side by side, and the README's decision rule applied mechanically (batch 14, task 6).
//   node scripts/eval/retrieval/compare.js <results.json>...
// Per run: the right-file and any-expected rates, the medians of turns, latency and cost. Per candidate: its runs, the
// mean right-file rate over them, the run-to-run spread (highest rate minus lowest), the mean any-expected rate, the
// median cost over its counted cases (run.js's counted), the files it adds. The rule (README.md): a candidate beats today
// only when its mean right-file rate is above today's by more than the larger spread of the two, and each needs two runs.
// Among the winners the higher mean wins; a tie on the rate goes to the cheaper median cost, then to fewer files added.
// With none: "today stays". Runs over different cases, evaluators or models are refused; runs that counted different
// cases (a case that did not finish on the pinned model in one run and did in another) decide nothing ("none yet").
// Exit 0, or 1 when a file is not a retrieval results.json or the runs do not match.

const fs = require('node:fs');
const { measures, counted, median } = require('./run.js');

// rates are fractions of whole numbers: two that differ by less than this are equal (0.65 - 0.55 is not above 0.10)
const EPS = 1e-9;
const pct = (x) => (x === null ? 'n/a' : `${(x * 100).toFixed(1)}%`);
const points = (x) => `${(x * 100).toFixed(1)} points`;
const usd4 = (x) => (x === null ? 'n/a' : x.toFixed(4));
const mean = (xs) => xs.reduce((a, x) => a + x, 0) / xs.length;
const cmp = (x, y) => (Math.abs(x - y) <= EPS ? 0 : x < y ? -1 : 1);

function compare(runs) {
  const key = (r) => JSON.stringify([r.cases.map((c) => c.id), r.config && r.config.evaluator_sha256, r.config && r.config.model]);
  if (new Set(runs.map(key)).size > 1) throw new Error('the runs are not over the same cases, evaluator and model: compare runs of one case file');
  const rows = runs.map((run) => ({ run, m: measures(run.cases) }));
  for (const { run, m } of rows) if (m.right_file.rate === null) throw new Error(`run ${run.run_id} scored no case for the right file`);
  const byName = new Map();
  for (const x of rows) {
    if (!byName.has(x.run.candidate.name)) byName.set(x.run.candidate.name, []);
    byName.get(x.run.candidate.name).push(x);
  }
  const cands = [...byName].map(([name, xs]) => {
    const rates = xs.map((x) => x.m.right_file.rate);
    const any = xs.map((x) => x.m.any_expected.rate).filter((v) => v !== null);
    const costs = xs.flatMap((x) => x.run.cases.filter(counted).map((c) => c.cost_usd)).filter((n) => Number.isFinite(n)).sort((a, b) => a - b);
    const files = Array.isArray(xs[0].run.candidate.files) ? xs[0].run.candidate.files.length : 0;
    return { name, runs: xs.length, mean: mean(rates), spread: Math.max(...rates) - Math.min(...rates), any: any.length ? mean(any) : null, cost: median(costs), files };
  });

  const lines = [
    '# Retrieval runs compared',
    '',
    '| Candidate | Label | Run | Right file | Any expected | Turns median | Latency ms median | Cost US dollars median / total |',
    '|---|---|---|---|---|---|---|---|',
    ...rows.map(({ run, m }) => `| ${run.candidate.name} | ${String(run.label).replace(/\|/g, '\\|')} | ${run.run_id} | ${m.right_file.numerator}/${m.right_file.denominator} (${pct(m.right_file.rate)}) | ${m.any_expected.numerator}/${m.any_expected.denominator} (${pct(m.any_expected.rate)}) | ${m.turns.median ?? 'n/a'} | ${m.latency_ms.median === null ? 'n/a' : Math.round(m.latency_ms.median)} | ${usd4(m.cost_usd.median)} / ${usd4(m.cost_usd.total)} |`),
    '',
    '| Candidate | Runs | Mean right file | Spread | Mean any expected | Median cost US dollars | Files added |',
    '|---|---|---|---|---|---|---|',
    ...cands.map((c) => `| ${c.name} | ${c.runs} | ${pct(c.mean)} | ${pct(c.spread)} | ${pct(c.any)} | ${usd4(c.cost)} | ${c.files} |`),
    '',
    '## Decision (the rule of scripts/eval/retrieval/README.md)',
    '',
    ...rows.map(({ run, m }) => `- run ${run.run_id} (${run.candidate.name}): counted ${m.ran} of ${m.cases} cases`),
  ];
  // each run's rates are over the cases it counted: the rule holds only when every run counted the same ones
  const countedIds = (run) => run.cases.filter(counted).map((c) => c.id).sort().join('\n');
  const unlike = runs.filter((r) => countedIds(r) !== countedIds(runs[0])).map((r) => r.run_id);
  if (unlike.length) {
    lines.push(`decision: none yet, the runs did not count the same cases (${unlike.join(', ')} counted other cases than ${runs[0].run_id}), so their rates are not over the same cases; today stays`);
    return { decision: 'today', lines };
  }
  const today = cands.find((c) => c.name === 'today');
  if (!today || today.runs < 2) {
    lines.push(`decision: none yet, today ${today ? 'has one run and needs two' : 'has no run'}; today stays`);
    return { decision: 'today', lines };
  }
  const winners = [];
  for (const c of cands.filter((x) => x.name !== 'today')) {
    if (c.runs < 2) { lines.push(`- ${c.name}: one run, needs two; not decided`); continue; }
    const diff = c.mean - today.mean;
    const spread = Math.max(c.spread, today.spread);
    const wins = diff > spread + EPS;
    lines.push(`- ${c.name}: mean ${pct(c.mean)} against today's ${pct(today.mean)}, ${points(diff)}; the larger spread is ${points(spread)}: ${wins ? 'beyond it' : 'not beyond it'}`);
    if (wins) winners.push(c);
  }
  winners.sort((a, b) => cmp(b.mean, a.mean) || cmp(a.cost === null ? Infinity : a.cost, b.cost === null ? Infinity : b.cost) || a.files - b.files || (a.name < b.name ? -1 : 1));
  if (!winners.length) {
    lines.push('decision: today stays (no candidate beats today\'s mean right-file rate by more than the larger run-to-run spread)');
    return { decision: 'today', lines };
  }
  const w = winners[0];
  lines.push(`decision: ${w.name} beats today (mean right-file rate ${pct(w.mean)} against ${pct(today.mean)}${winners.length > 1 ? `; chosen over ${winners.slice(1).map((x) => x.name).join(', ')} by the higher mean, then the cheaper median cost, then fewer files added` : ''})`);
  return { decision: w.name, lines };
}

function main(argv, io = {}) {
  const out = io.out || ((s) => process.stdout.write(`${s}\n`));
  const err = io.err || ((s) => process.stderr.write(`${s}\n`));
  if (!argv.length || argv.includes('--help') || argv.includes('-h')) {
    out('Usage: node scripts/eval/retrieval/compare.js <results.json>... (the results.json files of scripts/eval/retrieval/run.js)');
    return argv.length ? 0 : 1;
  }
  const runs = [];
  for (const [i, file] of argv.entries()) {
    let d = null;
    try { d = JSON.parse(fs.readFileSync(file, 'utf8')); } catch { /* reported below */ }
    if (!d || !Array.isArray(d.cases) || !d.candidate || typeof d.candidate.name !== 'string') { err(`compare: argument ${i + 1} is not a readable retrieval results.json`); return 1; }
    runs.push(d);
  }
  try {
    compare(runs).lines.forEach((l) => out(l));
    return 0;
  } catch (e) {
    err(`compare: ${e.message}`);
    return 1;
  }
}

module.exports = { compare, main };

if (require.main === module) process.exitCode = main(process.argv.slice(2));
