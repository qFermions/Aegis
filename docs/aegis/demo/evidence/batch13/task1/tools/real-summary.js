'use strict';
// real-summary.js <folder>: batch 13, task 1. Prints what the real ask-aegis, judged and desk sessions saved under <folder>
// (ask1/, judged/, desk/): each answer's shape record, the session's cost, model, turns and time, and the first line of the
// answer that came back. No path and no answer body is printed.
const fs = require('node:fs');
const path = require('node:path');

const dir = process.argv[2];
const read = (...p) => JSON.parse(fs.readFileSync(path.join(dir, ...p), 'utf8'));
const out = {};
const ask = read('ask1', 'result.json');
out['ask-aegis'] = { shape: read('ask1', 'shape.json'), cost_usd: ask.total_cost_usd, models: Object.keys(ask.modelUsage || {}), num_turns: ask.num_turns, duration_ms: ask.duration_ms, first_line: fs.readFileSync(path.join(dir, 'ask1', 'answer.md'), 'utf8').split('\n')[0] };
const judged = read('judged', 'results.json');
const c = judged.cases[0];
out['judged runner'] = { case: c.id, shape: c.sut.shape, follow_up_shape: c.sut.follow_up_shape, sut_cost_usd: c.sut.cost_usd, judge_cost_usd: c.judge && c.judge.cost_usd, models: [c.sut.model, c.judge && c.judge.model], num_turns: c.sut.num_turns, duration_ms: c.sut.duration_ms, verdict: `${c.verdict} ${c.total}/${c.max}`, first_line: c.sut.answer.split('\n')[0], returned_with_line: c.sut.answer_returned !== c.sut.answer };
// the desk is optional: the code review 1 round ran ask-aegis and the judged runner only
if (fs.existsSync(path.join(dir, 'desk', 'run.json'))) {
  const run = read('desk', 'run.json');
  const k = run.tickets[0];
  const s4 = k.steps.find((s) => s.n === 4);
  out.desk = { ticket: k.id, closing_state: k.closing_state, shape: k.shape, cost_usd: s4.cost_usd, model: s4.model, turns: s4.turns, first_line: String(s4.output || '').split('\n')[0] };
}
console.log(JSON.stringify(out, null, 2));
