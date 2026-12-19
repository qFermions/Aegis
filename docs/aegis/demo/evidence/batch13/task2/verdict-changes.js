#!/usr/bin/env node
'use strict';
// verdict-changes.js <base scripts dir> <results.json> <audit dir> [<cases.jsonl>]
// Batch 13, task 2: every saved answer of a judged run scored twice, with the checks of a base commit (its scripts/ folder
// unpacked elsewhere, for example by `git archive <commit> scripts | tar -x -C <dir>`) and with the checks at the current
// commit; prints each check whose verdict differs and each case whose verdict differs, by id and check name only. The
// judge's saved result is reused for both; the head run hands the case's tool server audit lines to claims-match-calls.
const fs = require('node:fs');
const path = require('node:path');

const repo = path.resolve(__dirname, '..', '..', '..', '..', '..', '..');
const [baseDir, resultsFile, auditDir, casesArg] = process.argv.slice(2);
if (!auditDir) { process.stderr.write('Usage: node verdict-changes.js <base dir holding scripts/> <results.json> <audit dir> [<cases.jsonl>]\n'); process.exit(2); }
const mods = (root) => ({
  checks: require(path.join(root, 'scripts/eval/judged/checks.js')),
  expert: require(path.join(root, 'scripts/demo/expert-rules.js')),
  judge: require(path.join(root, 'scripts/eval/judged/judge.js')),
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
for (const r of run.cases) {
  const c = byCase.get(r.id);
  if (!c || !r.sut || r.sut.state !== 'OK' || !r.judge || r.judge.state !== 'OK') continue;
  scored += 1;
  const audit = readAudit(path.join(auditDir, `${r.id}-tool-audit.jsonl`));
  const score = (m, withAudit) => {
    const det = [...m.checks.runChecks(c, r.sut), ...m.expert.judgedChecks(c, r.sut, ...(withAudit ? [audit] : []))];
    return { det, verdict: m.judge.caseVerdict(c, r.sut, det, r.judge, pins).verdict };
  };
  const b = score(base, false);
  const h = score(head, true);
  verdicts.base[b.verdict] += 1;
  verdicts.head[h.verdict] += 1;
  for (const x of h.det) {
    const y = b.det.find((d) => d.check === x.check);
    if (!y || y.verdict !== x.verdict) changedChecks.push(`${r.id} ${x.check}: ${y ? y.verdict : 'absent'} to ${x.verdict}`);
  }
  if (b.verdict !== h.verdict) changedCases.push(`${r.id}: ${b.verdict} to ${h.verdict}`);
}
out.push(`run ${run.run_id}: ${scored} saved answers with a judged result scored with the base checks and with the checks at head`);
out.push(`base: ${JSON.stringify(verdicts.base)}; head: ${JSON.stringify(verdicts.head)}`);
out.push(`checks whose verdict changed: ${changedChecks.length}`, ...changedChecks.map((s) => `  ${s}`));
out.push(`cases whose verdict changed: ${changedCases.length}`, ...changedCases.map((s) => `  ${s}`));
process.stdout.write(`${out.join('\n')}\n`);
