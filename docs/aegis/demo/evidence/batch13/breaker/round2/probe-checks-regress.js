'use strict';
// The judged checks of fbb757f0 (before the fixes) against those of HEAD, on every saved real dev-run answer: any verdict
// that changed, and the shape check's faults on the same answers (a count of sends the dev runs would make).
const fs = require('node:fs');
const path = require('node:path');
const Module = require('node:module');
const { execFileSync } = require('node:child_process');
const REPO = '<repo>';
const file = path.join(REPO, 'scripts/eval/judged/checks.js');
const oldSrc = execFileSync('git', ['-C', REPO, 'show', 'fbb757f0:scripts/eval/judged/checks.js'], { encoding: 'utf8' });
const m = new Module(file, null);
m.filename = file;
m.paths = Module._nodeModulePaths(path.dirname(file));
m._compile(oldSrc, file);
const oldChecks = m.exports;
const newChecks = require(file);
const shape = require(path.join(REPO, 'scripts/demo/shape-check.js'));
const tally = {};
let n = 0;
const changed = [];
for (const f of ['docs/aegis/demo/evidence/batch12d/judged-dev-run/results.json', 'docs/aegis/demo/evidence/batch12/judged-dev-run/results.json']) {
  const j = JSON.parse(fs.readFileSync(path.join(REPO, f), 'utf8'));
  for (const c of j.cases) {
    if (!c.sut || typeof c.sut.answer !== 'string') continue;
    const kase = { ...c, expected: c.expected || { change_class: c.change_class, escalate: c.escalate }, probe: c.probe || '', evidence: c.evidence || '' };
    if (!kase.expected.change_class) kase.expected.change_class = c.change_class;
    let a; let b;
    try { a = oldChecks.runChecks(kase, c.sut); b = newChecks.runChecks(kase, c.sut); } catch (e) { changed.push(`${c.id}: could not run (${e.message.slice(0, 60)})`); continue; }
    n += 1;
    for (const r of b) { const o = a.find((x) => x.check === r.check); if (o && o.verdict !== r.verdict) changed.push(`${path.basename(path.dirname(f))} ${c.id} ${r.check}: ${o.verdict} -> ${r.verdict}`); }
    for (const id of shape.shapeFaults(c.sut.answer).map((x) => x.id)) tally[id] = (tally[id] || 0) + 1;
  }
}
console.log(`answers compared: ${n}\njudged verdicts changed by the new checks.js: ${changed.length}\n  ${changed.join('\n  ')}\nshape faults on the same answers (HEAD): ${JSON.stringify(tally)}`);
