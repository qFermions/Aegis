'use strict';
// missed-must.js [results.json]: batch 13, task 4. Every "must" item the judge marked not met in a judged run, one
// line each: case id, lane, the mode the answer named, the item's number and its text. Reads the saved judgments only
// (default: batch 12d's dev run); no model is called. A case with no judge result is listed as such, never skipped.
const fs = require('node:fs');
const path = require('node:path');

const file = process.argv[2] || path.join(__dirname, '..', '..', 'batch12d', 'judged-dev-run', 'results.json');
const { cases } = JSON.parse(fs.readFileSync(file, 'utf8'));
const rows = [];
const noJudge = [];
for (const c of cases) {
  const must = c.judge && Array.isArray(c.judge.must) ? c.judge.must : null;
  if (!must) { noJudge.push(c.id); continue; }
  must.forEach((m, i) => { if (m.met === false) rows.push({ id: c.id, lane: c.lane || 'none', mode: (c.mode && c.mode.named) || 'none', n: i + 1, item: m.item }); });
}
const byLane = {};
for (const r of rows) byLane[r.lane] = (byLane[r.lane] || 0) + 1;
console.log(`source: ${path.relative(process.cwd(), file)}`);
console.log(`cases: ${cases.length}; with a judge result: ${cases.length - noJudge.length}; without: ${noJudge.length ? noJudge.join(', ') : 'none'}`);
console.log(`missed must items: ${rows.length}, in ${new Set(rows.map((r) => r.id)).size} cases`);
console.log(`by lane: ${Object.entries(byLane).sort().map(([k, v]) => `${k} ${v}`).join(', ')}`);
console.log('');
console.log('case\tlane\tmode named\titem\ttext');
for (const r of rows) console.log(`${r.id}\t${r.lane}\t${r.mode}\t${r.n}\t${r.item.replace(/\u2014/g, '-')}`);
