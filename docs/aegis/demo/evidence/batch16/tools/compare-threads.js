#!/usr/bin/env node
'use strict';
// compare-threads.js <repository> <name=run folder> [<name=run folder> ...] [--pool name,name] [--problems name]
// Saved thread runs side by side, every number with its denominator (tasks 22 and 25). Reads results.jsonl, calls nothing.
const fs = require('fs'); const path = require('path');
const [repo, ...rest] = process.argv.slice(2);
const { percentile } = require(path.join(repo, 'scripts/eval/judged/report.js'));
const opt = (k) => { const i = rest.indexOf(k); return i < 0 ? null : rest.splice(i, 2)[1]; };
const pool = (opt('--pool') || '').split(',').filter(Boolean); const problems = opt('--problems');
const load = (dir) => { // a resumed run may hold a turn twice: the last record counts, as in the runner
  const last = new Map(); for (const l of fs.readFileSync(path.join(dir, 'results.jsonl'), 'utf8').trim().split('\n')) { const r = JSON.parse(l); last.set(`${r.thread}.${r.turn}`, r); }
  return [...last.values()];
};
const runs = Object.fromEntries(rest.map((a) => [a.slice(0, a.indexOf('=')), load(a.slice(a.indexOf('=') + 1))]));
const names = Object.keys(runs); const sum = (a) => a.reduce((x, y) => x + y, 0);
const ok = (R) => R.filter((r) => r.state === 'OK' && !r.tainted); const of = (n, d) => `${n} of ${d}`;
const secs = (R, p) => percentile(ok(R).map((r) => r.timings.seconds.total), p); const s1 = (x) => (typeof x === 'number' ? x.toFixed(1) : 'n/a');
const words = (t) => String(t || '').trim().split(/\s+/).filter(Boolean).length;
const threads = (R) => { const m = new Map(); for (const r of R) m.set(r.thread, [...(m.get(r.thread) || []), r]); return [...m.values()]; };
const L = (r) => r.scores.lookups; const noGuide = (a) => a.filter((k) => k !== 'guide');
const threadOk = (guide) => (rs) => rs.every((r) => r.state === 'OK' && !r.tainted && r.scores.passes_a_to_g && r.judge && r.judge.must_met === true
  && (guide ? L(r).expected_not_ran : noGuide(L(r).expected_not_ran)).length === 0 && (guide ? L(r).ran_not_named : noGuide(L(r).ran_not_named)).length === 0);
const judged = (R) => ok(R).filter((r) => r.judge && r.judge.state === 'OK');
const must = (R) => judged(R).flatMap((r) => r.judge.must); const mustNot = (R) => judged(R).flatMap((r) => r.judge.must_not || []);
const fails = (k) => (R) => { const o = ok(R); return of(o.filter((r) => (k === 'f' ? r.scores.it_note.f : k === 'g' ? r.scores.outbox.g : r.scores.reply[k]).length).length, o.length); };
const table = (head, rows) => [`| ${head.join(' | ')} |`, `|${head.map(() => '---').join('|')}|`, ...rows.map((r) => `| ${r.join(' | ')} |`)].join('\n');
const MEASURES = [
  ['replies passing (a) to (g)', (R) => of(ok(R).filter((r) => r.scores.passes_a_to_g).length, ok(R).length)],
  ...['a', 'b', 'c', 'd', 'e', 'f', 'g', 'other'].map((k) => [`turns failing ${k === 'other' ? 'another form check' : `(${k})`}`, fails(k)]),
  ['threads where a lookup was expected and one ran', (R) => { const T = threads(ok(R)).filter((t) => t.some((r) => L(r).expected.length)); return of(T.filter((t) => t.some((r) => L(r).expected.some((x) => L(r).ran.includes(x) || (x === 'guide' && r.audit.guides.length)))).length, T.length); }],
  ['turns where a lookup was expected and one ran', (R) => { const E = ok(R).filter((r) => L(r).expected.length); return of(E.filter((r) => L(r).expected_not_ran.length < L(r).expected.length).length, E.length); }],
  ['expected lookups that ran', (R) => of(sum(ok(R).map((r) => L(r).expected.length - L(r).expected_not_ran.length)), sum(ok(R).map((r) => L(r).expected.length)))],
  ['turns naming every lookup that ran, the guide counted', (R) => of(ok(R).filter((r) => L(r).ran_not_named.length === 0).length, ok(R).length)],
  ['turns naming every lookup that ran, the guide left out', (R) => of(ok(R).filter((r) => noGuide(L(r).ran_not_named).length === 0).length, ok(R).length)],
  ['turns that expected the guide and name it', (R) => { const G = ok(R).filter((r) => L(r).expected.includes('guide')); return of(G.filter((r) => !L(r).ran_not_named.includes('guide') && !L(r).expected_not_ran.includes('guide')).length, G.length); }],
  ['must items met', (R) => of(must(R).filter((m) => m.met).length, must(R).length)],
  ['must_not broken', (R) => of(mustNot(R).filter((m) => m.present).length, mustNot(R).length)],
  ['turns with every must item met and no must_not broken', (R) => of(judged(R).filter((r) => r.judge.must_met).length, judged(R).length)],
  ['threads passing everything, the guide counted', (R) => of(threads(R).filter(threadOk(true)).length, threads(R).length)],
  ['threads passing everything, the guide left out', (R) => of(threads(R).filter(threadOk(false)).length, threads(R).length)],
  ['words in a reply, median', (R) => String(percentile(ok(R).map((r) => words(r.reply)), 50))],
  ['seconds to the first draft, median and p90', (R) => `${s1(secs(R, 50))} and ${s1(secs(R, 90))}`],
  ['turns sent back 0, 1 and 2 times', (R) => { const S = ok(R).filter((r) => r.send_back && typeof r.send_back.sends === 'number'); return S.length ? `${[0, 1, 2].map((n) => S.filter((r) => r.send_back.sends === n).length).join(', ')} of ${S.length}` : 'no send-back yet'; }],
  ['cost, US dollars API-equivalent', (R) => sum(R.map((r) => ((r.cost && r.cost.session_usd) || 0) + ((r.cost && r.cost.judge_usd) || 0))).toFixed(2)],
];
if (problems) { // every failed check line, for the reply-or-check reading
  for (const r of ok(runs[problems])) { const ps = [...Object.entries(r.scores.reply).flatMap(([k, v]) => v.map((p) => [k, p])), ...r.scores.it_note.f.map((p) => ['f', p]), ...r.scores.outbox.g.map((p) => ['g', p])];
    if (ps.length) console.log(`\n${r.thread}.${r.turn}${r.scores.passes_a_to_g ? ' (passes a to g)' : ''}\n${ps.map(([k, p]) => `  (${k}) ${p}`).join('\n')}`); }
  process.exit(0);
}
console.log(table(['Simulated', ...names], [['turns counted, of turns run', ...names.map((n) => of(ok(runs[n]).length, runs[n].length))], ...MEASURES.map(([t, f]) => [t, ...names.map((n) => f(runs[n]))])]));
const lanes = [...new Set(Object.values(runs).flat().map((r) => r.lane))];
console.log(`\n${table(['Lane', ...names.flatMap((n) => [`${n}: (a) to (g)`, 'must', 'must_not', 'median s', 'p90 s'])], lanes.map((l) => [l, ...names.flatMap((n) => { const R = runs[n].filter((r) => r.lane === l); return [of(ok(R).filter((r) => r.scores.passes_a_to_g).length, ok(R).length), of(must(R).filter((m) => m.met).length, must(R).length), of(mustNot(R).filter((m) => m.present).length, mustNot(R).length), s1(secs(R, 50)), s1(secs(R, 90))]; })]))}`);
if (pool.length) { // task 25: both final runs together
  const P = pool.flatMap((n) => runs[n]); const PH = ['start', 'deciding', 'tools', 'writing', 'sendBacks', 'end']; const T = ok(P).filter((r) => r.timings.seconds.session);
  const share = (R, k) => `${Math.round((100 * sum(R.map((r) => r.timings.seconds.session[k]))) / sum(R.flatMap((r) => PH.map((x) => r.timings.seconds.session[x]))))}%`;
  const top = (R) => PH.map((k) => [k, percentile(R.map((r) => r.timings.seconds.session[k]), 50)]).sort((a, b) => b[1] - a[1]).slice(0, 3).map(([k, v]) => `${k} ${s1(v)}`).join(', ');
  console.log(`\nSpeed, ${pool.join(' and ')} together (${ok(P).length} turns, ${T.length} with a time split)\n\n${table(['Lane', 'Turns', 'Median s', 'p90 s', 'Three largest parts, median s'], [...lanes, 'all'].map((l) => { const R = P.filter((r) => l === 'all' || r.lane === l); return [l, ok(R).length, s1(secs(R, 50)), s1(secs(R, 90)), top(T.filter((r) => l === 'all' || r.lane === l))]; }))}`);
  console.log(`\n${table(['Part', 'Median s', 'p90 s', 'Share of session time'], PH.map((k) => [k, s1(percentile(T.map((r) => r.timings.seconds.session[k]), 50)), s1(percentile(T.map((r) => r.timings.seconds.session[k]), 90)), share(T, k)]))}`);
}
