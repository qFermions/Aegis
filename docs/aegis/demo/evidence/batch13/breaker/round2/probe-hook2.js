'use strict';
// The real shape-hook.js as a process: F7 (stop_hook_active keeps the count), the state file's last field, recoverTurn on
// what the hook saved, and the hook's time on a 2 MB event.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const REPO = '<repo>';
const HOOK = path.join(REPO, 'scripts/demo/shape-hook.js');
const shape = require(path.join(REPO, 'scripts/demo/shape-check.js'));
const bad = 'Mode: Ask first\nWhich laptop? Since when?';
const good = 'Mode: Ask first\nWhich laptop is it?';
const base = fs.mkdtempSync(path.join(os.tmpdir(), 'aegis-b13-breaker-hook2-'));
let k = 0;
const fresh = () => { const d = path.join(base, `s${k += 1}`); fs.mkdirSync(d, { mode: 0o700 }); return path.join(d, 'state.json'); };
function run(file, ev) {
  const t0 = Date.now();
  const r = spawnSync(process.execPath, [HOOK, file], { input: JSON.stringify(ev), encoding: 'utf8', timeout: 60000, maxBuffer: 1 << 26 });
  let kind = 'stop goes ahead';
  if (r.stdout) { const o = JSON.parse(r.stdout); kind = o.hookSpecificOutput ? `SEND (${/send (\d) of/.exec(o.hookSpecificOutput.additionalContext)[1]})` : 'systemMessage (fault shown)'; }
  return `${kind}; exit ${r.status}; ${Date.now() - t0} ms${r.stderr ? `; stderr: ${r.stderr.trim().slice(0, 70)}` : ''}`;
}
const ev = (extra) => ({ hook_event_name: 'Stop', session_id: 's1', prompt_id: 'p1', stop_hook_active: false, last_assistant_message: bad, ...extra });
const out = [];
const st = (f) => { const s = JSON.parse(fs.readFileSync(f, 'utf8')); return `sends ${s.sends}, key ${s.key}, last ${s.last === null ? 'null' : JSON.stringify(String(s.last).slice(0, 30))}`; };
// K1 prompt id changes at each stop while stop_hook_active is true (F7)
{ const f = fresh(); out.push(`K1 stop 1 (p1, active false): ${run(f, ev())}`); for (let i = 2; i <= 5; i += 1) out.push(`K1 stop ${i} (p${i}, active true): ${run(f, ev({ prompt_id: `p${i}`, stop_hook_active: true }))}`); out.push(`K1 state: ${st(f)}`); }
// K2 prompt id absent/present flips with stop_hook_active true
{ const f = fresh(); out.push(`K2 stop 1 (none): ${run(f, ev({ prompt_id: undefined }))}`); out.push(`K2 stop 2 (p1, active): ${run(f, ev({ stop_hook_active: true }))}`); out.push(`K2 stop 3 (none, active): ${run(f, ev({ prompt_id: undefined, stop_hook_active: true }))}`); }
// K3 a new message (new prompt id, active false) after two sends starts at zero
{ const f = fresh(); run(f, ev()); run(f, ev({ stop_hook_active: true })); out.push(`K3 message 1 stop 3: ${run(f, ev({ stop_hook_active: true }))}`); out.push(`K3 message 2 stop 1 (p2, active false): ${run(f, ev({ prompt_id: 'p2' }))}`); }
// K4 a new message whose first stop says active true (should the CLI ever say so): the count carries over, no send
{ const f = fresh(); run(f, ev()); run(f, ev({ stop_hook_active: true })); out.push(`K4 message 2 stop 1 (p2, active TRUE): ${run(f, ev({ prompt_id: 'p2', stop_hook_active: true }))}`); }
// K5 state deleted between stops while active (still resets: nothing to keep)
{ const f = fresh(); for (let i = 1; i <= 3; i += 1) { out.push(`K5 stop ${i}, state deleted before: ${run(f, ev({ stop_hook_active: i > 1 }))}`); fs.rmSync(f, { force: true }); } }
// L1 last after a send, then a good answer: recoverTurn returns the good one
{ const f = fresh(); run(f, ev()); run(f, ev({ stop_hook_active: true, last_assistant_message: good })); const r = shape.recoverTurn({ file: f }); out.push(`L1 after send then good answer: ${st(f)}; recoverTurn answer ${JSON.stringify(r && r.answer)}; returned first line ${JSON.stringify(r && r.answer_returned.split('\n')[0])}`); }
// L2 a later answer over 256 KB: last becomes null, recoverTurn returns null (no stale answer)
{ const f = fresh(); run(f, ev()); out.push(`L2 stop 2 with a 300 KB answer: ${run(f, ev({ stop_hook_active: true, last_assistant_message: `${bad}${'x'.repeat(300 * 1024)}` }))}`); out.push(`L2 state: ${st(f)}; recoverTurn ${JSON.stringify(shape.recoverTurn({ file: f }))}`); }
// L3 a later stop the hook refuses (over 4 MB): last keeps the earlier answer
{ const f = fresh(); run(f, ev()); out.push(`L3 stop 2 with a 5 MB answer: ${run(f, ev({ stop_hook_active: true, last_assistant_message: `Mode: Ask first\nSECOND?${'y'.repeat(5 << 20)}` }))}`); const r = shape.recoverTurn({ file: f }); out.push(`L3 state: ${st(f)}; recoverTurn answer is the earlier one: ${JSON.stringify(r && r.answer)}`); }
// L4 last missing in a Stop event after a send: last null
{ const f = fresh(); run(f, ev()); run(f, ev({ stop_hook_active: true, last_assistant_message: undefined })); out.push(`L4 send, then an event with no message: ${st(f)}; recoverTurn ${JSON.stringify(shape.recoverTurn({ file: f }))}`); }
// T1 the hook on a 3.9 MB hostile event (inside its 4 MB cap)
{ const f = fresh(); const hostile = `Mode: Engineer answer\n## Human-run and read-back${' '.repeat(3.9 * 1024 * 1024)}x\n`; out.push(`T1 hook on a 3.9 MB closing-heading line: ${run(f, ev({ last_assistant_message: hostile }))}`); }
{ const f = fresh(); const hostile = `**Mode: Fix card**${' '.repeat(3.9 * 1024 * 1024)}x\n${'## Fix\n'.repeat(1000)}`; out.push(`T2 hook on a 3.9 MB first line: ${run(f, ev({ last_assistant_message: hostile }))}`); }
console.log(out.join('\n'));
fs.rmSync(base, { recursive: true, force: true });
