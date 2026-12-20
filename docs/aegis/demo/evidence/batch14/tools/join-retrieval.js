#!/usr/bin/env node
'use strict';
// join-retrieval.js <part 1 results.json> <part 2 results.json> [<part 3 results.json> ...] <out results.json>
// Batch 14, task 6: a retrieval run cut by the usage limit is finished by running its cases with no session (state not
// OK) again as another part. This joins the parts into one record over part 1's cases in part 1's order: a case a later
// part ran takes the latest such part's record. The joined record keeps every part's run id and spend, so
// scripts/eval/retrieval/compare.js compares it like one run. Reads and writes local files only; calls no model.
const fs = require('node:fs');
const assert = require('node:assert/strict');

const args = process.argv.slice(2);
if (args.length < 3) { process.stderr.write('Usage: node join-retrieval.js <part 1> <part 2> [...] <out results.json>\n'); process.exit(2); }
const out = args.pop();
const parts = args.map((f) => JSON.parse(fs.readFileSync(f, 'utf8')));
const [first] = parts;
for (const p of parts) {
  assert.equal(p.candidate.name, first.candidate.name, 'every part is the same candidate');
  assert.equal(p.config.evaluator_sha256, first.config.evaluator_sha256, 'every part is scored by the same evaluator');
  assert.equal(p.config.model, first.config.model, 'every part ran on the same model');
}
const latest = new Map();
parts.forEach((p, i) => p.cases.forEach((c) => latest.set(c.id, { ...c, run_part: i + 1 })));
const cases = first.cases.map((c) => latest.get(c.id));
assert.deepEqual(cases.map((c) => c.id), first.cases.map((c) => c.id), 'the joined run holds part 1 cases in order');
for (const p of parts.slice(1)) for (const c of p.cases) assert.ok(first.cases.some((x) => x.id === c.id), `${c.id} of a later part is a case of part 1`);
const joined = {
  ...first,
  run_id: parts.map((p) => p.run_id).join('+'),
  label: first.label,
  parts: parts.map((p, i) => ({ part: i + 1, run_id: p.run_id, head_commit: p.head_commit, started: p.started, finished: p.finished, spent_usd: p.spent_usd, cases: cases.filter((c) => c.run_part === i + 1).length })),
  spent_usd: parts.reduce((a, p) => a + (p.spent_usd || 0), 0),
  summary: undefined,
  cases,
};
delete joined.summary;
fs.writeFileSync(out, `${JSON.stringify(joined, null, 2)}\n`);
const ok = cases.filter((c) => c.state === 'OK').length;
process.stdout.write(`${first.candidate.name}: ${cases.length} cases, ${ok} ran (state OK); from parts ${joined.parts.map((p) => `${p.part}: ${p.cases}`).join(', ')}\n`);
