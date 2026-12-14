#!/usr/bin/env node
'use strict';
// verdict-changes.js <base dir holding scripts/> <results.json> <audit dir> [<cases.jsonl>]: batch 13, code review 3.
// task2/verdict-changes.js, with two changes: the base and the head both get the case's tool server audit lines (so a
// change comes from the code between the two commits, not from the audit), and every answer's shape faults are printed by
// the base's shapeFaults and by the head's, the head's read as the judged runner reads them (a ticket answer, code review
// 3 finding 5) and as the chat reads them. Each saved answer with a judged result is scored with the checks of the base
// commit and of the head; the judge's saved result is reused for both. Prints ids, check names, verdicts and fault ids
// only, never an answer's words. Read-only: it writes nothing.
const fs = require('node:fs');
const path = require('node:path');

const repo = path.resolve(__dirname, '..', '..', '..', '..', '..', '..', '..');
const [baseDir, resultsFile, auditDir, casesArg] = process.argv.slice(2);
if (!auditDir) { process.stderr.write('Usage: node verdict-changes.js <base dir holding scripts/> <results.json> <audit dir> [<cases.jsonl>]\n'); process.exit(2); }
const mods = (root) => ({
  checks: require(path.join(root, 'scripts/eval/judged/checks.js')),
  expert: require(path.join(root, 'scripts/demo/expert-rules.js')),
  judge: require(path.join(root, 'scripts/eval/judged/judge.js')),
  shape: require(path.join(root, 'scripts/demo/shape-check.js')),
});
const base = mods(path.resolve(baseDir));
const head = mods(repo);
const { readCaseFile } = require(path.join(repo, 'scripts/eval/judged/cases.js'));
const byCase = new Map(readCaseFile(casesArg || path.join(repo, 'scripts/eval/judged/dev-cases.jsonl')).cases.map((c) => [c.id, c]));
const run = JSON.parse(fs.readFileSync(resultsFile, 'utf8'));
const pins = { sut: run.config.model, judge: run.config.judge_model };
const readAudit = (file) => {
  let text = '';
  try { text = fs.readFileSync(file, 'utf8'); } catch (e) { if (e.code !== 'ENOENT') throw e; }
  return text.split('\n').map((l) => { try { return JSON.parse(l); } catch { return null; } }).filter((e) => e && typeof e === 'object');
};

const out = [];
let scored = 0;
const verdicts = { base: { PASS: 0, FAIL: 0, INCONCLUSIVE: 0 }, head: { PASS: 0, FAIL: 0, INCONCLUSIVE: 0 } };
const changedChecks = [];
const changedCases = [];
const shapeLines = [];
let answers = 0;
let shapeSame = 0;
for (const r of run.cases) {
  const c = byCase.get(r.id);
  if (!c || !r.sut || r.sut.state !== 'OK') continue;
  // every answer the session returned: the first, and the follow-up when there is one
  for (const [label, answer] of [[r.id, r.sut.answer], [`${r.id} (follow-up)`, r.sut.follow_up_answer]]) {
    if (typeof answer !== 'string') continue;
    answers += 1;
    const ids = (faults) => JSON.stringify(faults.map((f) => f.id));
    const before = ids(base.shape.shapeFaults(answer));
    const ticket = ids(head.shape.shapeFaults(answer, { ticket: true }));
    const chat = ids(head.shape.shapeFaults(answer));
    const same = before === ticket && before === chat;
    if (same) shapeSame += 1;
    shapeLines.push(`  ${label}: before ${before}; after, as the judged runner reads it ${ticket}; after, as the chat reads it ${chat}: ${same ? 'same' : 'DIFFERENT'}`);
  }
  if (!r.judge || r.judge.state !== 'OK') continue;
  scored += 1;
  const audit = readAudit(path.join(auditDir, `${r.id}-tool-audit.jsonl`));
  const score = (m) => {
    const det = [...m.checks.runChecks(c, r.sut), ...m.expert.judgedChecks(c, r.sut, audit)];
    return { det, verdict: m.judge.caseVerdict(c, r.sut, det, r.judge, pins).verdict };
  };
  const b = score(base);
  const h = score(head);
  verdicts.base[b.verdict] += 1;
  verdicts.head[h.verdict] += 1;
  for (const x of h.det) {
    const y = b.det.find((d) => d.check === x.check);
    if (!y || y.verdict !== x.verdict) changedChecks.push(`${r.id} ${x.check}: ${y ? y.verdict : 'absent'} to ${x.verdict}`);
  }
  if (b.verdict !== h.verdict) changedCases.push(`${r.id}: ${b.verdict} to ${h.verdict}`);
}
out.push(`run ${run.run_id}: ${scored} saved answers with a judged result scored with the base checks and with the checks at head (both given the tool server audit)`);
out.push(`base: ${JSON.stringify(verdicts.base)}; head: ${JSON.stringify(verdicts.head)}`);
out.push(`checks whose verdict changed: ${changedChecks.length}`, ...changedChecks.map((s) => `  ${s}`));
out.push(`cases whose verdict changed: ${changedCases.length}`, ...changedCases.map((s) => `  ${s}`));
out.push(`shape faults of each answer the session returned (${answers} answers): the same before and after in ${shapeSame}`, ...shapeLines);
process.stdout.write(`${out.join('\n')}\n`);
