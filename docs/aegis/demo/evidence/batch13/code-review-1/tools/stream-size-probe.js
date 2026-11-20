'use strict';
// stream-size-probe.js <on|off>: batch 13, code review 1 finding 12. One real session with the judged runner's own
// arguments (backends.sutArgs: the tools on, 24 turns, the shape hook) on an invented engineering ticket, with or without
// --include-partial-messages and a 3 US dollar guard. Prints the stdout's bytes, its lines, its stream_event lines, the
// result's num_turns and cost, and the shape check's sends: how much the per-call usage events add.
const { spawnSync } = require('node:child_process');
const path = require('node:path');

const repo = path.resolve(__dirname, '..', '..', '..', '..', '..', '..', '..');
const backends = require(path.join(repo, 'scripts/eval/judged/backends.js'));
const shape = require(path.join(repo, 'scripts/demo/shape-check.js'));
const on = process.argv[2] === 'on';
const ticket = 'Since this morning our internal wiki returns 504 Gateway Timeout for about one request in five; the load balancer health checks show both web nodes healthy, and the database CPU is at 30 percent. Nothing was deployed this week.';
const prompt = backends.buildSutPrompt({ ticket, evidence: '', follow_up: '' });
const stateFile = shape.newShapeFile();
const args = [...backends.sutArgs({ prompt, maxTurns: backends.DEFAULT_MAX_TURNS, shapeFile: stateFile, partialMessages: on }), '--max-budget-usd', '3'];
const run = spawnSync('claude', args, { cwd: repo, env: backends.scrubEnv(process.env, backends.readExampleNames()), encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, timeout: 900000 });
const lines = run.stdout.split('\n').filter(Boolean);
let result = null;
let events = 0;
for (const l of lines) {
  let e;
  try { e = JSON.parse(l); } catch { continue; }
  if (e.type === 'stream_event') events += 1;
  if (e.type === 'result') result = e;
}
const state = shape.readShapeState(stateFile);
shape.dropShapeFile(stateFile);
console.log(JSON.stringify({ partial_messages: on, exit: run.status, stdout_bytes: Buffer.byteLength(run.stdout), lines: lines.length, stream_event_lines: events, num_turns: result && result.num_turns, cost_usd: result && result.total_cost_usd, models: result ? Object.keys(result.modelUsage || {}) : [], sends: state ? state.sends : null }));
