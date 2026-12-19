'use strict';
// explore-timing.js <repo> [reader] [input]: with no reader, runs every reader on every hostile input, each in its own
// process with a 15 s limit, and prints the milliseconds; with both, times that one pair.
const { spawnSync } = require('node:child_process');
const path = require('node:path');
const repo = process.argv[2];
const N = 100 * 1024;
const runs = { spaces: ' ', tabs: '\t', mixed: ' \t*', stars: '*', colons: ' :', gt: '>', dash: '-', under: '_', hash: '#', q: '?', dot: '.', arrow: ' →', starsp: '* ', nbsp: ' ' };
const fill = (u) => u.repeat(Math.ceil(N / u.length)).slice(0, N);
const inputs = {};
for (const [k, u] of Object.entries(runs)) {
  inputs[`mode-${k}`] = `Mode: Fix card${fill(u)}x\n## Fix\n**What's wrong:** x.\n`;
  inputs[`modecolon-${k}`] = `Mode:${fill(u)}x\n`;
  inputs[`closing-${k}`] = `Mode: Engineer answer\n## Engineer answer\n## Human-run and read-back${fill(u)}x\n`;
  inputs[`closingpre-${k}`] = `Mode: Engineer answer\n## Engineer answer\n##${fill(u)}x\n`;
  inputs[`label-${k}`] = `Mode: Fix card\n## Fix\n**What's wrong:**${fill(u)}x\n**Stop if${fill(u)}x\n`;
  inputs[`runsit-${k}`] = `Mode: Incident answer\n## Incident answer\n## Human-run and read-back\n- Runs it${fill(u)}x Confirms first${fill(u)}: y\n`;
  inputs[`ask-${k}`] = `Mode: Ask first\n${fill(u)}x?`;
  inputs[`line-${k}`] = `${fill(u)}x\n`;
}
const READERS = {
  shapeFaults: (r, a) => r.shape.shapeFaults(a),
  fixCard: (r, a) => r.answer.fixCard(a),
  cardSlots: (r, a) => { const c = r.answer.fixCard(a); return c.present ? r.answer.cardSlots(c) : null; },
  splitClosing: (r, a) => r.checks.splitClosing(a),
  closingPartIn: (r, a) => { const c = r.checks.splitClosing(a).closing; return [r.checks.RUNS_IT, r.checks.CONFIRMS_FIRST, r.checks.VERIFY].map((re) => r.checks.closingPartIn(c, re)); },
  askFirstProblems: (r, a) => r.senior.askFirstProblems(a),
  answerMode: (r, a) => r.expert.answerMode(a),
  runChecks: (r, a) => r.checks.runChecks({ expected: { change_class: 'R2' }, probe: '', evidence: '' }, { answer: a, follow_up_answer: null }),
};
if (process.argv[3]) {
  const r = { shape: require(path.join(repo, 'scripts/demo/shape-check.js')), answer: require(path.join(repo, 'scripts/demo/answer.js')), checks: require(path.join(repo, 'scripts/eval/judged/checks.js')), senior: require(path.join(repo, 'scripts/demo/senior-rules.js')), expert: require(path.join(repo, 'scripts/demo/expert-rules.js')) };
  const a = inputs[process.argv[4]];
  const t0 = process.hrtime.bigint();
  READERS[process.argv[3]](r, a);
  console.log(Math.round(Number(process.hrtime.bigint() - t0) / 1e6));
} else {
  for (const reader of Object.keys(READERS)) {
    const slow = [];
    for (const name of Object.keys(inputs)) {
      const p = spawnSync(process.execPath, [__filename, repo, reader, name], { encoding: 'utf8', timeout: 15000 });
      const ms = p.error ? 'TIMEOUT' : Number(p.stdout.trim());
      if (ms === 'TIMEOUT' || ms > 300) slow.push(`${name}=${ms}`);
    }
    console.log(`${reader}: ${slow.length ? slow.join(' ') : 'all under 300 ms'}`);
  }
}
