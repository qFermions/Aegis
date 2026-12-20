'use strict';
require('../adapters/socket-tripwire.js');
// shape-hook.test.js: batch 13, task 1. The Stop hook every sealed session carries (scripts/demo/shape-hook.js), run as
// the CLI runs it: a child process with the Stop event as JSON on stdin and its state file as its one argument.
// EXPECTED DECISION (written before the code)
// - A faulty answer: the hook prints {"hookSpecificOutput":{"hookEventName":"Stop","additionalContext":<the exact fault>}}
//   (the CLI's non-error way to continue the turn) and exits 0, after it saved the count
//   in its state file (0600, in a 0700 folder outside the repository). The third faulty stop of a prompt prints only a
//   systemMessage that names the fault; a right answer prints nothing.
// - It fails open on every failure, so a session can never loop or hang on it: unreadable input, input over the size
//   cap, a state file it cannot read or write, and a crash all exit 1 (a non-blocking error to the CLI: the stop goes
//   ahead) with no block printed, and no count is changed. A send happens only after its count is saved.
// - It prints no environment value, starts no process, opens no socket and evaluates no text.
// - shapeHooks gives the inline settings one Stop hook in exec form with a time limit; shapeRecord gives the judged
//   runner's record, exactly { sends, faults, left, extra_ms, extra_cost_usd }; costAfterFirstSend splits the cost from
//   the stream's own per-call usage and returns null when the split does not add up to the CLI's total.
// Run: node --test scripts/demo/shape-hook.test.js

const assert = require('node:assert/strict');
const childProcess = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');

const shape = require('./shape-check.js');
const { REPO_ROOT, isInside } = require('../eval/judged/paths.js');

const FIX = path.join(__dirname, 'fixtures', 'batch13');
const read = (name) => fs.readFileSync(path.join(FIX, name), 'utf8');
const SECRET = 'shape-hook-test-secret-value';

function stateFile(t) {
  const file = shape.newShapeFile();
  t.after(() => shape.dropShapeFile(file));
  return file;
}
// Runs the hook as the CLI does; preload: a module given to node with --require, to make the hook crash.
function hook(file, stdin, { preload = null, extra = [] } = {}) {
  const args = [...(preload ? ['--require', preload] : []), shape.HOOK_PATH, ...(file === null ? [] : [file]), ...extra];
  const r = childProcess.spawnSync(process.execPath, args, { input: stdin, encoding: 'utf8', env: { PATH: process.env.PATH, AEGIS_SHAPE_TEST_SECRET: SECRET }, timeout: 20000 });
  let json = null;
  try { json = r.stdout.trim() ? JSON.parse(r.stdout) : null; } catch { json = 'not json'; }
  return { code: r.status, stdout: r.stdout, stderr: r.stderr, json };
}
const event = (answer, extra = {}) => JSON.stringify({ hook_event_name: 'Stop', session_id: 's-1', prompt_id: 'p-1', stop_hook_active: false, transcript_path: '/nowhere', cwd: REPO_ROOT, last_assistant_message: answer, ...extra });

// Wrong implementations this catches: a hook that blocks by exit 2 with the fault only on stderr (the CLI shows it as a
// hook error); a hook that prints the block before the count is saved (a crash between the two would send with no
// count); a state file other users can read.
test('a faulty answer is sent back with the exact fault, after the count is saved in a private state file', (t) => {
  const file = stateFile(t);
  const r = hook(file, event(read('card-slot-over.md')));
  assert.equal(r.code, 0, r.stderr);
  assert.equal(r.json.hookSpecificOutput.hookEventName, 'Stop');
  assert.match(r.json.hookSpecificOutput.additionalContext, /card-slot-over-budget/);
  assert.match(r.json.hookSpecificOutput.additionalContext, /What's wrong" has 17 words, its slot is 12/);
  const state = shape.readShapeState(file);
  assert.equal(state.sends, 1);
  assert.deepEqual(state.faults, [['card-slot-over-budget']]);
  if (process.platform !== 'win32') {
    assert.equal(fs.statSync(file).mode & 0o777, 0o600, 'the state file');
    assert.equal(fs.statSync(path.dirname(file)).mode & 0o777, 0o700, 'its folder');
  }
});

// Wrong implementation this catches: the count kept in the hook's memory (a new process every stop), so every stop
// sends again until the CLI's own cap of eight.
test('the real hook stops sending after two: the third stop of a prompt only shows the fault', (t) => {
  const file = stateFile(t);
  const bad = event(read('incident-partial-closing.md'));
  const runs = [hook(file, bad), hook(file, event(read('incident-partial-closing.md'), { stop_hook_active: true })), hook(file, event(read('incident-partial-closing.md'), { stop_hook_active: true }))];
  assert.deepEqual(runs.map((r) => r.code), [0, 0, 0]);
  assert.deepEqual(runs.map((r) => Boolean(r.json && r.json.hookSpecificOutput)), [true, true, false]);
  assert.match(runs[2].json.systemMessage, /^Shape check: this answer still breaks its shape after 2 sends back: closing-block-missing/);
  assert.equal(shape.readShapeState(file).sends, 2);
});

// Wrong implementation this catches: a hook that blocks any stop while stop_hook_active is true, or prints an empty
// object the CLI could read as a decision.
test('no send on a right answer: the hook prints nothing and exits 0', (t) => {
  const file = stateFile(t);
  const r = hook(file, event(read('engineer-right.md'), { stop_hook_active: true }));
  assert.equal(r.code, 0);
  assert.equal(r.stdout, '');
  assert.equal(shape.readShapeState(file).sends, 0);
});

// Code review 3, finding 5 (CR3-5). Wrong implementations this catches: a hook that ignores the flag its command carries
// (an Ask first question with no mode line in a ticket entry point is then never sent back); a hook that reads every
// answer as a ticket answer (the chat's plain replies are then sent back twice).
test('CR3-5: the hook run with --ticket sends back an answer with no mode line; the chat\'s hook, run without it, does not', (t) => {
  const answer = 'Which laptop is it, and since when does the screen stay black?';
  const ticket = hook(stateFile(t), event(answer), { extra: ['--ticket'] });
  assert.equal(ticket.code, 0, ticket.stderr);
  assert.match(String(ticket.json && ticket.json.hookSpecificOutput && ticket.json.hookSpecificOutput.additionalContext), /mode-not-named/);
  const chat = hook(stateFile(t), event(answer));
  assert.equal(chat.code, 0, chat.stderr);
  assert.equal(chat.stdout, '');
});

// Wrong implementations this catches: a hook that treats input it cannot read as a fault and blocks (fail closed: the
// session would loop to the CLI's cap with no fault it can fix); one that echoes the input or the environment.
test('fail open: unreadable input, input over the cap, a non-Stop event and a missing argument send nothing back', (t) => {
  const file = stateFile(t);
  const cases = {
    'not JSON': 'this is not JSON {',
    'JSON that is not an object': '42',
    'another event': JSON.stringify({ hook_event_name: 'UserPromptSubmit', prompt: 'x' }),
    'over the cap': event(`Mode: Ask first\n${'?'.repeat(shape.MAX_INPUT_BYTES)}`),
  };
  for (const [name, stdin] of Object.entries(cases)) {
    const r = hook(file, stdin);
    assert.equal(r.code, 1, `${name}: a non-blocking error`);
    assert.equal(r.stdout, '', `${name}: no decision`);
    assert.doesNotMatch(r.stderr, new RegExp(`${SECRET}|PATH=|this is not JSON`), `${name}: no input and no environment echoed`);
    assert.equal(fs.existsSync(file), false, `${name}: no count written`);
  }
  const none = hook(null, event(read('card-over-150.md')));
  assert.equal(none.code, 1);
  assert.equal(none.stdout, '');
});

// Wrong implementations this catches: a state file it cannot read treated as a fresh count (anything that can damage the
// file would reset the loop); a write failure ignored and the block printed anyway (a send with no saved count).
test('fail open: a state file it cannot read or write sends nothing back and changes no count', (t) => {
  const file = stateFile(t);
  fs.writeFileSync(file, '{"sends": 1, "faults": [', { mode: 0o600 });
  const garbled = hook(file, event(read('card-over-150.md')));
  assert.equal(garbled.code, 1);
  assert.equal(garbled.stdout, '');
  assert.equal(fs.readFileSync(file, 'utf8'), '{"sends": 1, "faults": [', 'left as it was');
  const missingDir = hook(path.join(path.dirname(file), 'no-such-folder', 'state.json'), event(read('card-over-150.md')));
  assert.equal(missingDir.code, 1);
  assert.equal(missingDir.stdout, '');
});

// Wrong implementations this catches: an exception that escapes as exit 2 (the CLI would send the session back with a
// stack trace as the reason); a crash after the block is printed.
test('fail open: a crash inside the hook or while it loads sends nothing back', (t) => {
  const file = stateFile(t);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'shape-crash-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const midway = path.join(dir, 'rename-throws.js');
  fs.writeFileSync(midway, "require('node:fs').renameSync = () => { throw new Error('simulated crash'); };\n");
  const r = hook(file, event(read('card-over-150.md')), { preload: midway });
  assert.notEqual(r.code, 0);
  assert.notEqual(r.code, 2);
  assert.equal(r.stdout, '');
  assert.equal(fs.existsSync(file), false, 'no count written');
  const atLoad = path.join(dir, 'load-throws.js');
  fs.writeFileSync(atLoad, "throw new Error('simulated crash at load');\n");
  const r2 = hook(file, event(read('card-over-150.md')), { preload: atLoad });
  assert.notEqual(r2.code, 0);
  assert.notEqual(r2.code, 2);
  assert.equal(r2.stdout, '');
});

// Wrong implementations this catches: a hook that shells out, opens a socket or evaluates text (a new capability for a
// session that has no Bash); one that requires a module that does.
test('the hook gives the session no new capability: no process, no network, no eval', () => {
  for (const file of [shape.HOOK_PATH, path.join(__dirname, 'shape-check.js')]) {
    const src = fs.readFileSync(file, 'utf8');
    assert.doesNotMatch(src, /require\(['"]node:(?:child_process|net|http|https|dgram|tls|dns|vm|worker_threads)['"]\)/, file);
    assert.doesNotMatch(src, /\beval\s*\(|new Function\s*\(/, file);
  }
});

// Wrong implementations this catches: the shell form (a command string a shell reads); no time limit, so a hung hook holds
// the session for the CLI's default ten minutes; a relative state path.
test('shapeHooks: one Stop hook in exec form, this Node binary, the hook by its absolute path, the state file, a time limit', () => {
  const hooks = shape.shapeHooks('/x/aegis-shape-1/state.json');
  assert.deepEqual(Object.keys(hooks), ['Stop']);
  const h = hooks.Stop[0].hooks[0];
  assert.deepEqual(h, { type: 'command', command: process.execPath, args: [shape.HOOK_PATH, path.resolve('/x/aegis-shape-1/state.json')], timeout: shape.HOOK_TIMEOUT_S });
  assert.ok(path.isAbsolute(shape.HOOK_PATH));
  assert.ok(shape.HOOK_TIMEOUT_S > 0 && shape.HOOK_TIMEOUT_S <= 60);
});

// Batch 16, task 22, fix round 1: only a Slack session's hook is given a turn folder (--reply). Wrong implementations this
// catches: the reply contract's checks run for every caller (ask-aegis, the chat, the desk and the judged and retrieval
// runners would be sent back for a missing it-note), and a send whose words changed for them.
test('the other callers: no turn folder in the hook\'s command, and the same text as before the Slack checks', (t) => {
  const { askArgs } = require('../ask-aegis.js');
  const { chatArgs } = require('../aegis-chat.js');
  const { sutArgs } = require('../eval/judged/backends.js');
  const file = stateFile(t);
  const sessions = {
    'ask-aegis': [askArgs('P', os.tmpdir(), '1', null, { shapeFile: file }), ['--ticket']],
    'the judged and retrieval runners': [sutArgs({ prompt: 'P', shapeFile: file }), ['--ticket']],
    chat: [chatArgs(null, os.tmpdir(), null, null, { shapeFile: file, typedFile: '/x/typed.txt' }), []],
  };
  for (const [name, [args, flags]] of Object.entries(sessions)) {
    const [stop] = JSON.parse(args[args.indexOf('--settings') + 1]).hooks.Stop;
    assert.deepEqual(stop.hooks, [{ type: 'command', command: process.execPath, args: [shape.HOOK_PATH, file, ...flags], timeout: shape.HOOK_TIMEOUT_S }], name);
  }
  const r = hook(file, event(read('ask-first-two-questions.md')), { extra: ['--ticket'] });
  assert.deepEqual(r.json, { hookSpecificOutput: { hookEventName: 'Stop', additionalContext: [
    'Aegis shape check, send 1 of 2: this answer breaks its own shape (docs/aegis/answer-format.md).',
    '- ask-first-several-questions: this Ask first answer has 2 question marks; it must be one question. Ask exactly one question (one question mark, at most 60 words) and nothing else.',
    'Fix only these faults and keep the rest of the answer as it is. Reply with the whole corrected answer and nothing else, from its mode line to its closing aegis-desk block.',
  ].join('\n') } });
});

// Wrong implementation this catches: a state folder inside the repository (a session could read it) or shared between
// sessions (two sessions would count each other's sends).
test('newShapeFile: a fresh private folder outside the repository for each session, removed by dropShapeFile', () => {
  const a = shape.newShapeFile();
  const b = shape.newShapeFile();
  try {
    assert.notEqual(path.dirname(a), path.dirname(b));
    for (const f of [a, b]) {
      assert.equal(isInside(fs.realpathSync(path.dirname(f)), fs.realpathSync(REPO_ROOT)), false);
      if (process.platform !== 'win32') assert.equal(fs.statSync(path.dirname(f)).mode & 0o777, 0o700);
      assert.equal(fs.existsSync(f), false, 'the hook writes it');
    }
  } finally { shape.dropShapeFile(a); shape.dropShapeFile(b); }
  assert.equal(fs.existsSync(path.dirname(a)), false);
});

// Wrong implementations this catches: left taken from the hook's last check instead of the answer the launcher returns;
// a missing state read as a crash of the record; keys other than the five the report reads.
test('shapeRecord: exactly the five keys; left from the launcher\'s own check; no state means no send', () => {
  const state = { key: 'prompt:p', sends: 2, faults: [['card-over-150'], ['card-over-150'], ['card-over-150']], first_stop_at: 1000 };
  const r = shape.shapeRecord({ state, answer: read('card-over-150.md'), endedAt: 4500, stdout: '', totalCost: 0.5 });
  assert.deepEqual(Object.keys(r), ['sends', 'faults', 'left', 'extra_ms', 'extra_cost_usd']);
  assert.deepEqual(r, { sends: 2, faults: state.faults, left: ['card-over-150', 'card-slot-over-budget'], extra_ms: 3500, extra_cost_usd: null });
  const none = shape.shapeRecord({ state: null, answer: read('card-right.md'), endedAt: 10 });
  assert.deepEqual(none, { sends: 0, faults: [[]], left: [], extra_ms: null, extra_cost_usd: 0 });
  const zero = shape.shapeRecord({ state: { key: 'k', sends: 0, faults: [[]], first_stop_at: 100 }, answer: read('card-right.md'), endedAt: 160 });
  assert.deepEqual(zero, { sends: 0, faults: [[]], left: [], extra_ms: 60, extra_cost_usd: 0 });
});

// The stream of a session with one send, in the CLI's --include-partial-messages form: each call's final usage and its
// stop_reason on its message_delta. The first stop is the end of the first call of the session's own thread that does
// not stop for a tool (a subagent's calls carry a parent tool use id); every call after it was made after the first
// stop. At the Opus 5.5 list prices (per million tokens: input 4, output 20, cache read 0.20, cache write 1 hour 8): a
// tool call 0.0001, a subagent call 0.0002, the first answer 0.003473 and the second 0.0059476.
const U = {
  tool: { input_tokens: 5, output_tokens: 4, cache_read_input_tokens: 0, cache_creation_input_tokens: 0, iterations: [{ cache_creation: { ephemeral_5m_input_tokens: 0, ephemeral_1h_input_tokens: 0 } }] },
  sub: { input_tokens: 10, output_tokens: 8, cache_read_input_tokens: 0, cache_creation_input_tokens: 0, iterations: [{ cache_creation: { ephemeral_5m_input_tokens: 0, ephemeral_1h_input_tokens: 0 } }] },
  first: { input_tokens: 2, cache_read_input_tokens: 17025, cache_creation_input_tokens: 0, output_tokens: 3, iterations: [{ cache_creation: { ephemeral_5m_input_tokens: 0, ephemeral_1h_input_tokens: 0 } }] },
  second: { input_tokens: 2, cache_read_input_tokens: 17058, cache_creation_input_tokens: 191, output_tokens: 50, iterations: [{ cache_creation: { ephemeral_5m_input_tokens: 0, ephemeral_1h_input_tokens: 191 } }] },
};
function streamOf({ calls = [['tool', 'tool_use'], ['sub', 'end_turn', 'toolu_1'], ['first', 'end_turn'], ['second', 'end_turn']], model = 'claude-opus-5-5', total } = {}) {
  const lines = [{ type: 'system', subtype: 'init', model }];
  for (const [u, stop, parent = null] of calls) {
    lines.push({ type: 'stream_event', parent_tool_use_id: parent, event: { type: 'message_start', message: { model, usage: { input_tokens: U[u].input_tokens } } } });
    lines.push({ type: 'stream_event', parent_tool_use_id: parent, event: { type: 'message_delta', delta: { stop_reason: stop }, usage: U[u] } });
    lines.push({ type: 'assistant', parent_tool_use_id: parent, message: { content: [{ type: 'text', text: u }] } });
  }
  lines.push({ type: 'result', subtype: 'success', result: 'second', total_cost_usd: total === undefined ? 0.0097206 : total });
  return lines.map((l) => JSON.stringify(l)).join('\n');
}

// Wrong implementations this catches: the cost after the first stop taken as a share of the total by tokens or by time
// (an estimate, not a measurement); a split that does not check itself against the CLI's total; another model priced at
// these prices; a tool call's end or a subagent's end read as the session's first stop.
test('costAfterFirstSend: the calls after the session\'s first stop, priced and checked against the CLI\'s own total', () => {
  assert.ok(Math.abs(shape.costAfterFirstSend(streamOf(), 0.0097206) - 0.0059476) < 1e-9, String(shape.costAfterFirstSend(streamOf(), 0.0097206)));
  assert.equal(shape.costAfterFirstSend(streamOf({ total: 0.02 }), 0.02), null, 'the split does not add up to the total');
  assert.equal(shape.costAfterFirstSend(streamOf({ model: 'claude-other-1' }), 0.0097206), null, 'a model with no known price');
  const one = [['tool', 'tool_use'], ['first', 'end_turn']];
  assert.equal(shape.costAfterFirstSend(streamOf({ calls: one, total: 0.003573 }), 0.003573), 0, 'no call after the first stop');
  assert.equal(shape.costAfterFirstSend('not a stream\n{', 0.01), null, 'no per-call usage to split');
});
