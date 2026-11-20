'use strict';
// turns-probe.js <max turns>: batch 13, code review 1 finding 6. One real print-mode session (backends.sutArgs, the tools
// off, a 1 US dollar guard) with the real shape hook, asked for a one-word reply that has no mode line, so the hook sends
// it back (mode-not-named) at each stop it may. Prints the result event's subtype, num_turns, answer and cost, each call's
// stop_reason, and the hook's count, to show how the CLI counts a continuation against --max-turns.
const { spawnSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');

const repo = path.resolve(__dirname, '..', '..', '..', '..', '..', '..', '..');
const backends = require(path.join(repo, 'scripts/eval/judged/backends.js'));
const shape = require(path.join(repo, 'scripts/demo/shape-check.js'));
const maxTurns = Number(process.argv[2]);
const stateFile = shape.newShapeFile();
const args = [...backends.sutArgs({ prompt: 'Do not use any tool. Reply with exactly the word first and nothing else.', maxTurns, persist: false, tools: false, shapeFile: stateFile, partialMessages: true }), '--max-budget-usd', '1'];
const t0 = Date.now();
const run = spawnSync('claude', args, { cwd: repo, env: backends.scrubEnv(process.env, backends.readExampleNames()), encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, timeout: 300000 });
const lines = [`== --max-turns ${maxTurns}: exit ${run.status}, ${Date.now() - t0} ms, stdout ${Buffer.byteLength(run.stdout)} bytes`];
for (const l of run.stdout.split('\n')) {
  let e;
  try { e = JSON.parse(l); } catch { continue; }
  if (e.type === 'stream_event' && e.event && e.event.type === 'message_delta') lines.push(`call ends: stop_reason ${e.event.delta && e.event.delta.stop_reason}`);
  if (e.type === 'assistant') for (const p of (e.message && e.message.content) || []) if (p.type === 'text') lines.push(`assistant text: ${JSON.stringify(p.text).slice(0, 80)}`);
  if (e.type === 'result') lines.push(`result: subtype ${e.subtype}, is_error ${e.is_error}, num_turns ${e.num_turns}, answer ${e.result === undefined ? '(none in the result event)' : JSON.stringify(e.result).slice(0, 80)}, cost_usd ${e.total_cost_usd}, models ${Object.keys(e.modelUsage || {}).join(',')}`);
}
const state = shape.readShapeState(stateFile);
lines.push(`hook count: ${state ? `sends ${state.sends}, faults ${JSON.stringify(state.faults)}` : 'no state'}`);
shape.dropShapeFile(stateFile);
console.log(lines.join('\n'));
