'use strict';
// fail-open-probe.js <works|crash|timeout>: batch 13, task 1. One real print-mode session (the judged runner's own arguments from
// backends.sutArgs, the tools off, a 1 US dollar guard) asked for an Ask first answer with two questions, which the shape
// check faults. Its Stop hook fails on purpose:
//   crash    the real shape hook, started with a module that throws while it loads (exit 1)
//   timeout  a hook that sleeps 60 seconds under a 3-second time limit
// Prints the exit code, how long the session took, its answer, its cost and model, and the CLI's own system events, so it
// shows what the CLI does when the hook fails: whether it sends the answer back or lets the stop go ahead.
const { spawnSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const repo = path.resolve(__dirname, '..', '..', '..', '..', '..', '..', '..');
const backends = require(path.join(repo, 'scripts/eval/judged/backends.js'));
const shape = require(path.join(repo, 'scripts/demo/shape-check.js'));
const how = process.argv[2];
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'fail-open-probe-'));
const stateFile = path.join(dir, 'state.json');
const preload = path.join(dir, 'throws.js');
fs.writeFileSync(preload, "throw new Error('probe: the hook crashes while it loads');\n");
// works: the real shape hook as every entry point sets it (shapeHooks), for comparison with the two failures
const hook = how === 'works' ? shape.shapeHooks(stateFile).Stop[0].hooks[0] : (how === 'crash'
  ? { type: 'command', command: process.execPath, args: ['--require', preload, shape.HOOK_PATH, stateFile], timeout: shape.HOOK_TIMEOUT_S }
  : { type: 'command', command: process.execPath, args: ['-e', 'setTimeout(() => {}, 60000)'], timeout: 3 });
const prompt = 'Do not use any tool. Reply with exactly these two lines and nothing else:\nMode: Ask first\nWhat happens when you open it? Since when has it happened?';
// works also asks for the per-call usage events and prints the judged runner's cost split of the stream against its total
let args = backends.sutArgs({ prompt, maxTurns: 6, persist: false, tools: false, partialMessages: how === 'works' });
const at = args.indexOf('--settings') + 1;
const settings = JSON.parse(args[at]);
settings.hooks = { Stop: [{ hooks: [hook] }] };
args[at] = JSON.stringify(settings);
args = [...args, '--max-budget-usd', '1'];
const t0 = Date.now();
const run = spawnSync('claude', args, { cwd: repo, env: backends.scrubEnv(process.env, backends.readExampleNames()), encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, timeout: 300000 });
const lines = [`== ${how}: exit ${run.status}, ${Date.now() - t0} ms`];
for (const l of run.stdout.split('\n')) {
  let e;
  try { e = JSON.parse(l); } catch { continue; }
  if (e.type === 'system' && e.subtype !== 'init') lines.push(`system ${e.subtype}: ${JSON.stringify(e.text || e.content || '').slice(0, 200)}`);
  if (e.type === 'user') for (const p of (e.message && e.message.content) || []) if (p.type === 'text') lines.push(`user text: ${JSON.stringify(p.text).slice(0, 900)}`);
  if (e.type === 'assistant') for (const p of (e.message && e.message.content) || []) if (p.type === 'text') lines.push(`assistant text: ${JSON.stringify(p.text).slice(0, 300)}`);
  if (e.type === 'stream_event' && e.event && e.event.type === 'message_delta') lines.push(`call ends: stop_reason ${e.event.delta && e.event.delta.stop_reason}, parent ${e.parent_tool_use_id || 'none'}, output_tokens ${e.event.usage && e.event.usage.output_tokens}`);
  if (e.type === 'result') lines.push(`answer: ${JSON.stringify(e.result)}`, `num_turns ${e.num_turns}, cost_usd ${e.total_cost_usd}, models ${Object.keys(e.modelUsage || {}).join(',')}`, `cost after the first stop (costAfterFirstSend): ${shape.costAfterFirstSend(run.stdout, e.total_cost_usd)}`);
}
lines.push(`state file written: ${fs.existsSync(stateFile)}${fs.existsSync(stateFile) ? ` ${fs.readFileSync(stateFile, 'utf8').replace(/"key":"[^"]*"/, '"key":"<prompt id>"')}` : ''}`, `shape faults of the answer: ${JSON.stringify(shape.shapeFaults((JSON.parse(run.stdout.split('\n').filter((l) => l.includes('"type":"result"'))[0] || '{}').result) || '').map((f) => f.id))}`);
fs.rmSync(dir, { recursive: true, force: true });
console.log(lines.join('\n'));
