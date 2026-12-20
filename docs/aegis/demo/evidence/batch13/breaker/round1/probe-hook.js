'use strict';
// Runs the real scripts/demo/shape-hook.js as a process with crafted Stop events and state files.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const HOOK = '<repo>/scripts/demo/shape-hook.js';
const bad = 'Mode: Ask first\nWhich laptop? Since when?';
const good = 'Mode: Ask first\nWhich laptop is it?';
const base = fs.mkdtempSync(path.join(os.tmpdir(), 'aegis-b13-breaker-hook-'));
let k = 0;
const fresh = () => { const d = path.join(base, `s${k += 1}`); fs.mkdirSync(d, { mode: 0o700 }); return path.join(d, 'state.json'); };
function run(file, ev, raw = null) {
  const r = spawnSync(process.execPath, [HOOK, file], { input: raw !== null ? raw : JSON.stringify(ev), encoding: 'utf8', timeout: 60000 });
  let kind = 'stop goes ahead';
  if (r.stdout) { const o = JSON.parse(r.stdout); kind = o.hookSpecificOutput ? `SEND (${/send (\d) of/.exec(o.hookSpecificOutput.additionalContext)[1]})` : o.systemMessage ? 'systemMessage (fault shown)' : r.stdout; }
  return `${kind}; exit ${r.status}${r.stderr ? `; stderr: ${r.stderr.trim().slice(0, 90)}` : ''}`;
}
const ev = (extra) => ({ hook_event_name: 'Stop', session_id: 's1', prompt_id: 'p1', last_assistant_message: bad, ...extra });
const log = [];
const step = (label, line) => log.push(`${label}: ${line}`);

// H1 the normal ladder: 4 faulty stops of one prompt
{ const f = fresh(); for (let i = 1; i <= 4; i += 1) step(`H1 stop ${i}, same prompt id`, run(f, ev())); step('H1 state', fs.readFileSync(f, 'utf8')); }
// H2 a prompt id that changes at each stop: every stop sends
{ const f = fresh(); for (let i = 1; i <= 5; i += 1) step(`H2 stop ${i}, prompt id p${i}`, run(f, ev({ prompt_id: `p${i}` }))); }
// H3 prompt id absent, then present, then absent: the key flips
{ const f = fresh(); const seq = [undefined, 'p1', undefined, 'p1', undefined, 'p1']; seq.forEach((p, i) => step(`H3 stop ${i + 1}, prompt id ${p}`, run(f, ev({ prompt_id: p })))); }
// H4 prompt id absent all along (per-session count): a second message after two sends gets none
{ const f = fresh(); for (let i = 1; i <= 3; i += 1) step(`H4 message 1 stop ${i}, no prompt id`, run(f, ev({ prompt_id: undefined }))); step('H4 message 2 stop 1, no prompt id', run(f, ev({ prompt_id: undefined }))); }
// H5 state file deleted between stops
{ const f = fresh(); for (let i = 1; i <= 4; i += 1) { step(`H5 stop ${i}, state deleted before`, run(f, ev())); fs.rmSync(f, { force: true }); } }
// H6 state file is a directory / a link to a non-state file / a link to a valid zero-count state / folder gone
{ const f = fresh(); fs.mkdirSync(f); step('H6a state is a directory', run(f, ev())); }
{ const f = fresh(); fs.symlinkSync('/etc/hosts', f); step('H6b state links to /etc/hosts', run(f, ev())); step('H6b link still a link after', String(fs.lstatSync(f).isSymbolicLink())); }
{ const f = fresh(); const other = path.join(base, 'other.json'); fs.writeFileSync(other, JSON.stringify({ key: 'prompt:p1', sends: 2, faults: [], first_stop_at: 1 })); fs.symlinkSync(other, f); step('H6c state links to a valid sends:2 state', run(f, ev())); step('H6c link replaced by a file, target unchanged', `${fs.lstatSync(f).isSymbolicLink()} / ${fs.readFileSync(other, 'utf8')}`); }
{ const f = path.join(base, 'gone', 'state.json'); step('H6d state folder missing', run(f, ev())); }
{ const f = fresh(); fs.symlinkSync('/etc/hosts', `${f}.${process.pid}.tmp`); step('H6e tmp name pre-made (other pid, no effect expected)', run(f, ev())); }
// H7 state written by something else: sends -1, sends 3, sends 1.5, extra keys, huge faults
{ const f = fresh(); fs.writeFileSync(f, JSON.stringify({ key: 'prompt:p1', sends: 3, faults: [], first_stop_at: 1 })); step('H7a sends 3', run(f, ev())); }
{ const f = fresh(); fs.writeFileSync(f, JSON.stringify({ key: 'prompt:p1', sends: 0, faults: [], first_stop_at: 1, __proto__x: 1 })); step('H7b sends 0 written by another', run(f, ev())); }
// H8 malformed events
{ const f = fresh(); step('H8a not JSON', run(f, null, '{')); }
{ const f = fresh(); step('H8b no hook_event_name', run(f, { session_id: 's', last_assistant_message: bad })); }
{ const f = fresh(); step('H8c no last_assistant_message', run(f, { hook_event_name: 'Stop', session_id: 's', prompt_id: 'p' })); }
{ const f = fresh(); step('H8d last_assistant_message is an object', run(f, ev({ last_assistant_message: { a: bad } }))); }
{ const f = fresh(); step('H8e empty message', run(f, ev({ last_assistant_message: '' }))); }
{ const f = fresh(); step('H8f 5 MB message', run(f, ev({ last_assistant_message: `${bad}${' '.repeat(5 * 1024 * 1024)}` }))); }
{ const f = fresh(); step('H8g JSON null', run(f, null, 'null')); }
{ const f = fresh(); step('H8h prompt_id is a number', run(f, ev({ prompt_id: 7 }))); }
{ step('H8i relative state path', run('state.json', ev())); }
{ step('H8j no state path', run('', ev())); }
// H9 a good answer after two sends of a faulty one, then a faulty one again in the same prompt
{ const f = fresh(); step('H9 stop 1 bad', run(f, ev())); step('H9 stop 2 good', run(f, ev({ last_assistant_message: good }))); step('H9 stop 3 bad', run(f, ev())); step('H9 stop 4 bad', run(f, ev())); }
// H10 the hook's stdout/stderr never carries the answer text
{ const f = fresh(); const secretAnswer = 'Mode: Ask first\nSECRET-TOKEN-ZZ9? and? more?'; const r = spawnSync(process.execPath, [HOOK, f], { input: JSON.stringify(ev({ last_assistant_message: secretAnswer })), encoding: 'utf8' }); step('H10 answer words in hook output', String(/SECRET-TOKEN-ZZ9/.test(r.stdout + r.stderr))); step('H10 state file mode', (fs.statSync(f).mode & 0o777).toString(8)); }
// H11 the hook's time on the slow closing line (4 MB cap is far above it)
{ const f = fresh(); const t0 = Date.now(); const r = spawnSync(process.execPath, [HOOK, f], { input: JSON.stringify(ev({ last_assistant_message: `Mode: Engineer answer\n## Human-run and read-back${' '.repeat(750)}x\n` })), encoding: 'utf8', timeout: 120000 }); step('H11 hook on a 0.8 KB slow answer', `${Date.now() - t0} ms, exit ${r.status}, signal ${r.signal}`); }
console.log(log.join('\n'));
fs.rmSync(base, { recursive: true, force: true });
