'use strict';
require('../../../scripts/adapters/socket-tripwire.js');
// send-back.test.js: a Slack answer that breaks the reply contract goes back to its own session (batch 16, task 22, fix
// round 1). runTurn runs here as the app runs it, over the judged tests' fake claude CLI (scripts/eval/judged/fixtures/
// fake-claude.js), which runs the real Stop hook of the session's own settings as the real CLI does; no model starts.
// Run: node --test apps/slack/src/send-back.test.js

const assert = require('node:assert/strict');
const childProcess = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');

const backends = require('../../../scripts/eval/judged/backends.js');
const shape = require('../../../scripts/demo/shape-check.js');
const { REPO_ROOT } = require('../../../scripts/eval/judged/paths.js');
const contract = require('./contract.js');
const { runTurn } = require('./session.js');
const { startSimulated } = require('./simulated.js');
const { answerWith, companyFolder, silentLogger } = require('./fakes.js');

const FAKE_CLI = path.join(REPO_ROOT, 'scripts', 'eval', 'judged', 'fixtures', 'fake-claude.js');
const made = [];
test.after(() => { for (const d of made) fs.rmSync(d, { recursive: true, force: true }); });
const tmp = () => { const d = fs.mkdtempSync(path.join(os.tmpdir(), 'aegis-slack-send-back-')); made.push(d); return d; };

const LOG = [{ kind: 'directory', query: 'U0ASKER', ok: true, found: true, summary: 'account found' }];
const NOTE = [
  'Observed: the print queue holds one stuck job.', 'Likely cause: a stuck job, not confirmed.', 'Smallest check: read the first job\'s error.',
  'Fix (a person runs it): clear the stuck job. Scope: one queue. Rollback: none needed. Read-back: a test page prints.', 'Prevention: watch the queue.',
].join('\n');
const withNote = (answer, note = NOTE) => answer.replace('```aegis-desk', `\`\`\`it-note\n${note}\n\`\`\`\n\n\`\`\`aegis-desk`);
const full = (reply, note) => withNote(answerWith(reply), note);
const RIGHT = 'Your printer is not broken: its queue is stuck on one job.\n\nI checked the directory and found you there. A technician clears the queue next and tells you here once it prints again.';
const LONG = `${RIGHT} ${'You can keep working on your files while you wait for that. '.repeat(13).trim()}`;

// One turn over the fake CLI. sut: its settings (answers_seq, tool_calls, cut_after_send ...); before(opts) runs before the
// session starts, after(opts, run) once it ended and before the app removes the turn's folder. spawn: runChild's own;
// splice(stdout): what the app reads of it.
async function turn(sut, { message = 'My printer will not print.', log = LOG, guides = [], before = () => {}, after = () => {}, spawn, splice = (s) => s, root = tmp() } = {}) {
  const stateDir = path.join(root, 'state');
  fs.mkdirSync(stateDir, { recursive: true });
  const customer = { id: 'cust-a', teamId: 'T0AAAA1', helpChannels: ['C0HELPA'], itChannel: 'C0ITA', guidesDir: path.join(root, 'guides'), directory: { kind: 'fake', file: path.join(root, 'people.json') }, devices: { jamf: null, fleet: null } };
  const config = { stateDir, autoPost: false, configFile: path.join(root, 'config.json'), customers: [customer] };
  fs.mkdirSync(customer.guidesDir, { recursive: true });
  for (const f of [config.configFile, customer.directory.file]) fs.writeFileSync(f, '{}');
  const cfg = path.join(root, 'fake.json');
  fs.writeFileSync(cfg, JSON.stringify({ sut }));
  const seen = { stateDir };
  const runClaude = async (opts) => {
    Object.assign(seen, { opts, hook: JSON.parse(opts.args[opts.args.indexOf('--settings') + 1]).hooks.Stop[0].hooks[0] });
    await before(seen);
    const run = await backends.runChild({ command: process.execPath, prefixArgs: [FAKE_CLI, '--fake-config', cfg], ...opts, spawn });
    seen.stdout = run.stdout;
    await after(seen);
    return { ...run, stdout: splice(run.stdout) };
  };
  const result = await runTurn({ config, customer, thread: null, message, lookups: { log, identity: null, devices: [] }, guides, attachments: [] }, { runClaude });
  // how many answers the session gave: one more than the sends it got
  seen.answers = seen.stdout.split('\n').filter((l) => /"type":"assistant"/.test(l) && /"type":"text"/.test(l)).length;
  return { result, seen };
}
const folderOf = (seen) => { const at = seen.hook.args.indexOf('--reply'); assert.ok(at > 0, `the hook is given no turn folder: ${seen.hook.args.slice(1).map((a) => path.basename(a)).join(' ')}`); return seen.hook.args[at + 1]; };
const letters = (checks) => Object.keys(checks).filter((k) => (checks[k] || []).length);

// Wrong implementations it catches: the contract checked only after the session ended (the long reply is the one stored, as
// in thread run 1); the first answer stored although the second is right; a right answer sent back.
test('a reply over the limit is sent back once, and the shorter second answer is the one stored', async () => {
  const { result, seen } = await turn({ answers_seq: [full(LONG), full(RIGHT)] });
  assert.equal(seen.answers, 2);
  assert.equal(result.askerReply, RIGHT);
  assert.deepEqual(result.problems, []);
  assert.deepEqual({ ...result.sendBack, seconds: null }, { sends: 1, sent: [['a']], left: [], seconds: null });
  assert.ok(result.sendBack.seconds >= 0 && result.sendBack.seconds < 60, String(result.sendBack.seconds));
  const right = await turn({ answers_seq: [full(RIGHT)] });
  assert.equal(right.seen.answers, 1);
  assert.deepEqual(right.result.sendBack, { sends: 0, sent: [], left: [], seconds: 0 });
});

// Wrong implementations it catches: a limit of its own for the contract's faults (four sends in all), no limit, and an
// answer held back or its problems dropped once the sends are used up.
test('a third faulty answer goes out with its problems listed, never a third send', async () => {
  const { result, seen } = await turn({ answers_seq: [full(LONG)] });
  assert.equal(seen.answers, 3, 'the first answer and one after each of two sends');
  assert.equal(result.askerReply, LONG);
  assert.ok(result.problems.some((p) => /^reply \(a\): \d+ words, more than 150$/.test(p)), result.problems.join(' / '));
  assert.deepEqual({ ...result.sendBack, seconds: null }, { sends: 2, sent: [['a'], ['a']], left: ['a'], seconds: null });
});

// Wrong implementation it catches: the contract's checks in a second Stop hook, so an answer with both kinds of fault
// gets two texts and two counts.
test('shape faults and contract faults together are one send', async () => {
  const bad = full(LONG).replace('**Done when:** a test page prints.', '**Done when:** a test page prints from the laptop and the queue stays empty for the rest of the whole day.');
  assert.deepEqual(shape.shapeFaults(bad, { ticket: true }).map((f) => f.id), ['card-slot-over-budget']);
  const { result, seen } = await turn({ answers_seq: [bad, full(RIGHT)] });
  assert.equal(seen.hook.command, process.execPath);
  assert.equal(JSON.parse(seen.opts.args[seen.opts.args.indexOf('--settings') + 1]).hooks.Stop.length, 1, 'one Stop hook');
  assert.equal(seen.answers, 2);
  assert.deepEqual(result.sendBack.sent, [['card-slot-over-budget', 'a']]);
  assert.equal(result.sendBack.sends, 1);
});

// Wrong implementations it catches: the it-note read only when its block is there (an answer with none passes), and a
// missing asker-reply block read as an empty reply with no fault.
test('an answer with no it-note block, or no asker-reply block, is sent back', async () => {
  const note = await turn({ answers_seq: [answerWith(RIGHT), full(RIGHT)] });
  assert.deepEqual(note.result.sendBack.sent, [['f']]);
  assert.equal(note.result.itNote, NOTE);
  const reply = await turn({ answers_seq: [full(null), full(RIGHT)] });
  assert.deepEqual(reply.result.sendBack.sent, [['missing']]);
  assert.equal(reply.result.askerReply, RIGHT);
  const never = await turn({ answers_seq: [full(null)] });
  assert.deepEqual(never.result.sendBack.left, ['missing']);
});

// The session's own calls: the hook reads them while the session is still open, the app after it ended. Wrong
// implementations it catches: the hook given no calls (every true check is sent back), the tool server's audit file as the
// source (a runbook read with Read is in no audit line, so the third row is sent back), a failed call counted as a check
// that ran, and a subagent's call left out.
test('a lookup the session ran itself counts in the hook as it does after the run, a failed one too', async () => {
  const said = (s) => full(`${RIGHT} ${s}`);
  const DNS = 'I also checked the DNS records for the printer.';
  const RUNBOOK = 'I also read our runbook on printers.';
  const dns = { name: 'mcp__aegis-tools__net_dns', input: { name: 'printer.example.com' } };
  const tls = { name: 'mcp__aegis-tools__net_tls', input: { host: 'printer.example.com' } };
  const read = { name: 'Read', input: { file_path: '.claude/commands/printer.md' } };
  const rows = [
    ['a check that ran', said(DNS), [dns], []],
    ['a check that failed', said(DNS), [{ ...dns, error: true }], ['d']],
    ['a runbook read with Read', said(RUNBOOK), [read], []],
    ['a runbook read that was refused', said(RUNBOOK), [{ ...read, error: true }], ['d']],
    ['a check a subagent made', said(DNS), [{ ...dns, parent: true }], []],
    ['a claimed check with no call', said(DNS), [], ['d']],
    ['a check that ran and is not named', full(RIGHT), [tls], ['d']],
    ['a failed check that is not named', full(RIGHT), [{ ...tls, error: true }], []],
  ];
  for (const [name, answer, toolCalls, want] of rows) {
    let inHook = null;
    const { result } = await turn({ answers_seq: [answer], tool_calls: toolCalls }, { after: (seen) => { inHook = require('./send-back.js').readGiven(folderOf(seen)).toolCalls; } });
    assert.deepEqual(letters(result.checks), want, `${name}: after the run`);
    assert.deepEqual(result.sendBack.sent, want.length ? [want, want] : [], `${name}: in the hook`);
    assert.equal(result.toolCalls.length, toolCalls.length);
    assert.deepEqual(inHook, result.toolCalls, `${name}: the same calls, in order, with their errors`);
  }
});

// Wrong implementations it catches: the hook's inputs where the session can read them (the asker's words and the log are
// in its prompt; the check's own inputs are not its business), or readable by another user, or left behind after the turn.
test('the hook\'s inputs and the session\'s calls sit in the turn\'s own folder, denied to every session, 0600, removed after', async () => {
  let files = [];
  let dir = null;
  const { seen } = await turn({ answers_seq: [full(RIGHT)] }, { after: (s) => { dir = folderOf(s); files = ['reply-inputs.json', 'stream.jsonl'].map((f) => ({ f, mode: fs.statSync(path.join(dir, f)).mode & 0o777 })); } });
  assert.equal(path.dirname(dir), path.join(seen.stateDir, 'turns'));
  if (process.platform !== 'win32') for (const { f, mode } of files) assert.equal(mode, 0o600, f);
  const deny = JSON.parse(seen.opts.args[seen.opts.args.indexOf('--settings') + 1]).permissions.deny;
  // the form the session writes: Claude Code matches a Windows path in its POSIX form (C:\x becomes /c/x), as in session.test.js
  const posix = (p) => p.split(path.sep).join('/').replace(/^\/+/, '').replace(/^([A-Za-z]):/, (m, d) => d.toLowerCase());
  for (const form of [seen.stateDir, fs.realpathSync(seen.stateDir)]) assert.ok(deny.includes(`Read(//${posix(form)}/**)`), form);
  assert.equal(fs.existsSync(dir), false, 'removed after the turn');
  assert.ok(!seen.opts.args[seen.opts.args.indexOf('-p') + 1].includes(dir), 'the prompt does not name it');
});

// The breaker's SB17: a killed app leaves its turn's folder, with the asker's words in it. Wrong implementations it catches:
// nothing cleared; everything under turns/ cleared (another process's running turn then loses the files its hook reads, and
// a file that is not the app's own is removed); a process of another user taken for one that is gone; and cleared only by a
// turn, so an app that starts and gets no message keeps it.
test('SB17: the app\'s start clears what a killed app left of its turns, never a running turn\'s folder or another file', async (t) => {
  const root = tmp();
  const stateDir = tmp();
  const turns = path.join(stateDir, 'turns');
  fs.mkdirSync(path.join(root, 'guides'));
  const customer = { id: 'cust-a', guidesDir: path.join(root, 'guides'), directory: { kind: 'fake', file: path.join(root, 'people.json') }, devices: {} };
  // a turn in a process of its own; body: what its session does
  const turnIn = (body) => ['-e', `require(${JSON.stringify(path.join(__dirname, 'session.js'))}).runTurn({ config: ${JSON.stringify({ stateDir, customers: [customer] })}, customer: ${JSON.stringify(customer)}, thread: null, message: 'My printer will not print.', lookups: { log: [] }, guides: [], attachments: [] }, { runClaude: () => { ${body} } })`];
  const start = () => startSimulated({ companyDirs: [companyFolder(tmp(), 'A')], stateDir, deps: { attachmentsRoot: tmp() } });
  const running = childProcess.spawn(process.execPath, turnIn('return new Promise(() => setInterval(() => {}, 1000))'), { stdio: 'ignore' });
  t.after(() => running.kill('SIGKILL'));
  for (let i = 0; i < 200 && !fs.existsSync(turns); i += 1) await new Promise((r) => setTimeout(r, 25));
  const [live] = fs.readdirSync(turns);
  assert.ok(live, 'premise: another process runs a turn');
  childProcess.spawnSync(process.execPath, turnIn('process.kill(process.pid, "SIGKILL")'));
  const [left] = fs.readdirSync(turns).filter((n) => n !== live);
  assert.ok(fs.existsSync(path.join(turns, left, 'reply-inputs.json')), 'premise: the killed turn left its inputs');
  // process 1 always runs, as another user (not on Windows)
  const kept = ['kept-by-hand', ...(process.platform === 'win32' ? [] : ['1-0123456789abcdef'])];
  for (const name of kept) fs.mkdirSync(path.join(turns, name));
  start();
  assert.deepEqual(fs.readdirSync(turns).sort(), [live, ...kept].sort());
  const gone = new Promise((r) => running.on('exit', r));
  running.kill('SIGKILL');
  await gone;
  start();
  assert.deepEqual(fs.readdirSync(turns).sort(), [...kept].sort());
});

// Breaker round 7, TF4 to TF7. Wrong implementations it catches: a left folder that cannot be removed stops the app's start,
// or every later turn; it stays and nobody is told; the log line names the folder; folders under this process's own id
// (left by an earlier life of it: a container's app has the same id each time) or with the old names stay at a start; and
// those cleared at a turn too, where they can be another turn of this app.
const bound = { skip: process.platform === 'win32' || process.getuid() === 0 ? 'mode bits bind neither on Windows nor for root' : false };
test('TF4 to TF7: a left turn folder that cannot be removed stops no start and no turn, and the start says how many stayed; the app\'s own earlier folders go at a start only', bound, async (t) => {
  const root = tmp();
  const turns = path.join(root, 'state', 'turns');
  const HEX = '0123456789abcdef';
  const stuck = `${childProcess.spawnSync(process.execPath, ['-e', '0']).pid}-${HEX}`;
  const own = `${process.pid}-${HEX}`;
  for (const name of [stuck, own, HEX, 'kept-by-hand']) { fs.mkdirSync(path.join(turns, name), { recursive: true }); fs.writeFileSync(path.join(turns, name, 'typed.txt'), 'x'); }
  fs.chmodSync(path.join(turns, stuck), 0o500);
  t.after(() => { try { fs.chmodSync(path.join(turns, stuck), 0o700); } catch { /* cleared */ } });
  const { result } = await turn({ answers_seq: [full(RIGHT)] }, { root });
  assert.equal(result.askerReply, RIGHT, 'the turn runs');
  assert.deepEqual(fs.readdirSync(turns).sort(), [stuck, own, HEX, 'kept-by-hand'].sort(), 'a turn clears neither its own app\'s folders nor the old names');
  const start = () => { const logger = silentLogger(); startSimulated({ companyDirs: [companyFolder(tmp(), 'A')], stateDir: path.join(root, 'state'), deps: { attachmentsRoot: tmp(), logger } }); return logger.said.filter(([level]) => level === 'warn').map(([, text]) => text); };
  const said = start();
  assert.deepEqual(fs.readdirSync(turns).sort(), [stuck, 'kept-by-hand'].sort());
  assert.equal(said.length, 1, said.join(' / '));
  assert.match(said[0], /\b1 turn folder\b.*could not be removed/);
  assert.ok(!said[0].includes(HEX) && !said[0].includes(root), said[0]);
  fs.chmodSync(path.join(turns, stuck), 0o700);
  assert.deepEqual(start(), [], 'nothing stayed, nothing said');
  assert.deepEqual(fs.readdirSync(turns), ['kept-by-hand']);
});

const CUT = { cut_after_send: { sends: 1, end: 'error_max_turns' } };
// The hook on its own, with a turn folder a test made: what it prints and the state it leaves.
const GIVEN = { asked: 'My printer will not print.', setup: '', log: LOG, guides: [], kinds: ['directory'], ids: [] };
function folder({ given = GIVEN, stream = '' } = {}) {
  const dir = tmp();
  if (given !== null) fs.writeFileSync(path.join(dir, 'reply-inputs.json'), typeof given === 'string' ? given : JSON.stringify(given));
  if (stream !== null) fs.writeFileSync(path.join(dir, 'stream.jsonl'), stream);
  return dir;
}
// lines of the session's stream, as the CLI writes them: a finished answer, a DNS check and its result
const line = (type, part) => `${JSON.stringify({ type, message: { content: [part] } })}\n`;
const said = (answer) => line('assistant', { type: 'text', text: answer });
const use = (id) => line('assistant', { type: 'tool_use', id, name: 'mcp__aegis-tools__net_dns', input: { name: 'printer.example.com' } });
const done = (id) => line('user', { type: 'tool_result', tool_use_id: id, is_error: false, content: 'ok' });
// The CLI has written the finished answer when it runs the hook, so it is put at the end of the folder's stream; rest: what
// is put there instead, 400 ms after the hook started, as by an app that was busy ('' for an answer that never comes).
function hook(answer, dir, { state = path.join(tmp(), 'state.json'), rest = null, flags = ['--ticket', '--reply', dir] } = {}) {
  const stream = path.join(dir, 'stream.jsonl');
  if (rest === null && fs.existsSync(stream)) fs.appendFileSync(stream, said(answer));
  if (rest) childProcess.spawn(process.execPath, ['-e', 'setTimeout(() => require("node:fs").appendFileSync(process.argv[1], process.argv[2]), 400)', stream, rest], { stdio: 'ignore' });
  const event = { hook_event_name: 'Stop', session_id: 's-1', prompt_id: 'p-1', stop_hook_active: false, transcript_path: '', cwd: REPO_ROOT, last_assistant_message: answer };
  const started = Date.now();
  const r = childProcess.spawnSync(process.execPath, [shape.HOOK_PATH, state, ...flags], { input: JSON.stringify(event), encoding: 'utf8', env: { PATH: process.env.PATH }, timeout: 20000 });
  return { code: r.status, stdout: r.stdout, stderr: r.stderr, ms: Date.now() - started, state: fs.existsSync(state), text: r.stdout ? (JSON.parse(r.stdout).hookSpecificOutput || {}).additionalContext : undefined };
}

// Wrong implementations it catches: a bad inputs file read as "nothing asked, no lookup ran" (every true claim is then sent
// back), one that blocks the stop (exit 2, or a loop), a missing stream read as "no call was made", and a hook that reads
// a file of any size.
test('a bad, missing or huge inputs file, or no stream, lets the stop go ahead with nothing sent and no count', async () => {
  const cases = {
    'no inputs file': folder({ given: null }),
    'not JSON': folder({ given: '{"asked": "My' }),
    'JSON that is not the inputs': folder({ given: '[]' }),
    'a field missing': folder({ given: { ...GIVEN, log: undefined } }),
    'a field of another type': folder({ given: { ...GIVEN, kinds: 'directory' } }),
    'a huge file': folder({ given: { ...GIVEN, asked: 'x'.repeat(shape.MAX_INPUT_BYTES) } }),
    'no stream of the session': folder({ stream: null }),
    'no such folder': path.join(tmp(), 'gone'),
  };
  for (const [name, dir] of Object.entries(cases)) {
    const r = hook(full(LONG), dir);
    assert.deepEqual([r.code, r.stdout, r.state], [1, '', false], name);
    assert.match(r.stderr, /the stop goes ahead/, name);
  }
  // the control: the same answer with right inputs is sent back
  assert.match(hook(full(LONG), folder()).text, /reply \(a\)/);
  // in a whole turn the app still checks the answer, and the record says the hook's check never ran
  const { result, seen } = await turn({ answers_seq: [full(LONG)] }, { before: (s) => fs.rmSync(path.join(folderOf(s), 'reply-inputs.json')) });
  assert.equal(seen.answers, 1);
  assert.ok(result.problems.some((p) => /^reply \(a\): /.test(p)));
  assert.deepEqual(result.sendBack, { sends: null, sent: [], left: ['a'], seconds: null });
});

// The breaker's SB7, SB8 and SB9: the app writes the session's output down as it reads it, so the hook can run before the
// finished answer, and the calls before it, are there. Wrong implementations the two tests catch: the stream read once, as
// it stands (nothing checked while the app is busy, or a true claim sent back as a check that did not run); one read again
// until its last line is whole (the second row below); a call with no result taken for a check that ran; the same answer
// found where the session gave it the time before (the last case); and a wait with no end.
test('SB7: a faulty answer is sent back although the app was busy when the session\'s output came in', async () => {
  const spawn = (...a) => { const c = childProcess.spawn(...a); c.stdout.once('data', () => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 1500)); return c; };
  const { result, seen } = await turn({ answers_seq: [full(LONG), full(RIGHT)] }, { spawn });
  assert.equal(seen.answers, 2);
  assert.deepEqual([result.askerReply, result.sendBack.sent], [RIGHT, [['a']]]);
});
test('SB8, SB9: the hook waits for the finished answer in the stream, and takes a call with no result as one that did not run', () => {
  const claim = full(`${RIGHT} I also checked the DNS records for the printer.`);
  const whole = `${use('t1')}${done('t1')}${said(claim)}`;
  for (const at of [whole.length - 1, use('t1').length, use('t1').length - 20, 0]) {
    const r = hook(claim, folder({ stream: whole.slice(0, at) }), { rest: whole.slice(at) });
    assert.deepEqual([r.code, r.stdout], [0, ''], `a true claim, with ${at} characters there when the hook starts: ${r.stderr}`);
  }
  assert.match(hook(claim, folder({ stream: use('t1') })).text, /it claims a dns check that did not run/);
  const never = hook(claim, folder({ stream: `${use('t1')}${done('t1')}` }), { rest: '' });
  assert.deepEqual([never.code, never.stdout, never.state], [1, '', false]);
  assert.ok(never.ms < 10000, `${never.ms} ms`);
  // sent back for the check; the session then runs it and gives the same answer again
  const dir = folder();
  const state = path.join(tmp(), 'state.json');
  assert.match(hook(claim, dir, { state }).text, /dns check that did not run/);
  assert.deepEqual(hook(claim, dir, { state, rest: whole }).stdout, '');
});

// Breaker round 7, HW2, HW3 and HW11. Wrong implementations it catches: the answer compared with one event's text, or with the
// line breaks between its blocks as they happen to be joined (5 seconds lost and nothing checked); every text since the
// last stop joined, so a word before the answer hides it; and the first line that equals the answer taken, so the calls
// made before the session said it again do not count for it.
test('HW2, HW3, HW11: an answer in several blocks is found however they come, and one said twice at its last line', () => {
  const bad = full(LONG);
  const at = bad.indexOf('## Details');
  const [a, b] = [bad.slice(0, at), bad.slice(at)];
  const two = `${JSON.stringify({ type: 'assistant', message: { content: [a, b].map((text) => ({ type: 'text', text })) } })}\n`;
  for (const [name, stream, given] of [['two events, joined with a line break', said(a.trimEnd()) + said(b), `${a.trimEnd()}\n${b}`], ['one event of two blocks', two, bad], ['a word of the session before them', said('Let me look.') + said(a) + said(b), bad]]) {
    const r = hook(given, folder({ stream }), { rest: '' });
    assert.match(String(r.text), /reply \(a\)/, `${name}: ${r.stderr}`);
    assert.ok(r.ms < 3000, `${name}: ${r.ms} ms`);
  }
  const claim = full(`${LONG} I also checked the DNS records for the printer.`);
  const stream = said(claim) + use('t1') + done('t1') + said(claim);
  const state = path.join(tmp(), 'state.json');
  assert.doesNotMatch(hook(claim, folder({ stream }), { rest: '', state }).text, /reply \(d\)/);
  assert.equal(JSON.parse(fs.readFileSync(state, 'utf8')).reads[0].end, stream.length - 1);
});

// Breaker round 7, HW9. Wrong implementations it catches: the shape check, which needs no stream, dropped with the reply
// checks; a reply judged without the stream (a true claim is then sent back); and, once such a send is out, a session cut
// with no answer the app can hold to its calls that crashes the turn, or stores an answer nobody checked.
test('HW9: when the answer never reaches the stream, its shape is still checked, and a session cut then ends as a failed turn', async () => {
  const card = full(LONG).replace('**Done when:** a test page prints.', `**Done when:** ${'a test page prints '.repeat(10)}.`);
  const alone = hook(card, folder(), { rest: '' });
  assert.equal(alone.code, 0, alone.stderr);
  assert.match(alone.text, /\n- card-slot-over-budget: /);
  assert.doesNotMatch(alone.text, /reply \(/);
  // whole turns whose stream file cannot be written, from the start or from the second answer on; at once, as each waits
  const noStream = (seen) => fs.mkdirSync(path.join(folderOf(seen), 'stream.jsonl'));
  let dir = null;
  const spawn = (...x) => { const c = childProcess.spawn(...x); c.stdout.on('data', (d) => { if (String(d).includes('a test page prints a test page')) { fs.rmSync(path.join(dir, 'stream.jsonl')); fs.mkdirSync(path.join(dir, 'stream.jsonl')); } }); return c; };
  const [cut, ended, half] = (await Promise.all([
    turn({ answers_seq: [card], ...CUT }, { before: noStream }),
    turn({ answers_seq: [card, full(RIGHT)] }, { before: noStream }),
    turn({ answers_seq: [full(LONG), card], cut_after_send: { sends: 2, end: 'error_max_turns' } }, { spawn, before: (seen) => { dir = folderOf(seen); } }),
  ])).map((x) => x.result);
  assert.deepEqual([cut.answer, cut.askerReply, cut.sendBack], [null, '', null]);
  assert.match(cut.problems.join(), /^the session did not finish \(ERROR: result error_max_turns\)$/);
  assert.deepEqual([ended.askerReply, ended.sendBack.sent, ended.problems], [RIGHT, [['card-slot-over-budget']], []]);
  assert.deepEqual([half.askerReply, half.sendBack.sent], [LONG, [['a'], ['card-slot-over-budget']]]);
  assert.ok(half.problems.some((p) => /cut after a send-back/.test(p) && !/last complete answer/.test(p)), half.problems.join(' / '));
});

// The breaker's SB19. Wrong implementation it catches: --reply read only where it stands after --ticket, so the hook of a
// command without it (shapeHooks with a turn folder and no ticket) holds the answer to no contract and says nothing.
test('SB19: the hook finds its flags by name, whatever the order', () => {
  const dir = folder();
  const own = shape.shapeHooks(path.join(tmp(), 'state.json'), { replyDir: dir }).Stop[0].hooks[0].args.slice(2);
  assert.equal(own.includes('--ticket'), false);
  for (const flags of [own, ['--reply', dir, '--ticket']]) assert.match(String(hook(full(LONG), dir, { flags }).text), /reply \(a\)/, flags[0]);
  // --ticket after the folder still counts: an answer with no mode line is a fault of a ticket session only
  assert.match(hook('You are next.', dir, { flags: ['--reply', dir, '--ticket'] }).text, /mode-not-named/);
  assert.doesNotMatch(hook('You are next.', dir, { flags: own }).text, /mode-not-named/);
});

// Wrong implementation it catches: a contract check that holds the session past the hook's time limit.
test('a hook past its time limit lets the stop go ahead', async () => {
  const { result, seen } = await turn({ answers_seq: [full(LONG)], hook_timeout_ms: 1 });
  assert.equal(seen.hook.timeout, shape.HOOK_TIMEOUT_S);
  assert.equal(seen.answers, 1);
  assert.equal(result.askerReply, LONG);
  assert.deepEqual(result.sendBack.left, ['a']);
});

// Wrong implementation it catches: a session cut after the send (past --max-turns) whose last complete answer is dropped,
// or returned with no record of the send.
test('a session cut after a send-back still gives its last complete answer', async () => {
  const { result } = await turn({ answers_seq: [full(LONG)], cut_after_send: { sends: 1, end: 'error_max_turns' } });
  assert.equal(result.askerReply, LONG);
  assert.ok(result.problems.some((p) => /cut after a send-back/.test(p)), result.problems.join(' / '));
  assert.deepEqual(result.sendBack, { sends: 1, sent: [['a']], left: ['a'], seconds: 0 });
});

// The breaker's SB5, SB6 and OC6: the answer of a session cut after a send is held to the calls made before it. Wrong
// implementations it catches: every call of the stream counted (the one the send asked for, made after the answer, then
// backs the claim the answer was sent back for, ended or not), no call counted (the last two rows), and a draft whose
// record of calls still backs the claim where the thread runner scores it again.
const beforeResult = (events) => (stdout) => { const at = stdout.lastIndexOf('{"type":"result"'); return `${stdout.slice(0, at)}${events}${stdout.slice(at)}`; };
const DNS_SAID = 'I also checked the DNS records for the printer.';
test('SB5, SB6: a cut answer is held to the calls made before it, and a call that never ended is none', async () => {
  const dns = { name: 'mcp__aegis-tools__net_dns', input: { name: 'printer.example.com' } };
  const rows = [
    ['started after the answer, never ended', full(`${RIGHT} ${DNS_SAID}`), [], use('t1'), ['d'], 0],
    ['ran only after the answer', full(`${RIGHT} ${DNS_SAID}`), [], use('t1') + done('t1'), ['d'], 0],
    ['ran before the answer', full(`${LONG} ${DNS_SAID}`), [dns], '', ['a'], 1],
    ['ran before the answer, and again after it', full(`${LONG} ${DNS_SAID}`), [dns], use('t1') + done('t1'), ['a'], 1],
  ];
  for (const [name, answer, toolCalls, later, left, calls] of rows) {
    const { result } = await turn({ answers_seq: [answer], tool_calls: toolCalls, ...CUT }, { splice: beforeResult(later) });
    assert.deepEqual([result.sendBack.sent, result.sendBack.left], [[left], left], name);
    assert.equal(result.problems.some((p) => /^reply \(d\): /.test(p)), left.includes('d'), `${name}: ${result.problems.join(' / ')}`);
    assert.equal(result.toolCalls.length, calls, name);
  }
});
test('OC6: the review card of a cut answer names the check that never ran, and its draft holds no call that backs it', async () => {
  const reply = `Your printer queue is stuck on one job. I found your account in the directory and your device in Jamf and Fleet. A technician clears it next. ${DNS_SAID}`;
  for (const [name, later] of [['never ended', use('t1')], ['ran after the answer', use('t1') + done('t1')]]) {
    const root = tmp();
    const cfg = path.join(root, 'fake.json');
    fs.writeFileSync(cfg, JSON.stringify({ sut: { answers_seq: [full(reply)], ...CUT } }));
    const runClaude = async (opts) => {
      const run = await backends.runChild({ command: process.execPath, prefixArgs: [FAKE_CLI, '--fake-config', cfg], ...opts });
      return { ...run, stdout: beforeResult(later)(run.stdout) };
    };
    const sim = startSimulated({ companyDirs: [companyFolder(root, 'A')], stateDir: tmp(), deps: { attachmentsRoot: tmp(), session: { runClaude } } });
    const { draft } = await sim.send({ companyId: 'company-a', user: 'U0SIMA01', text: 'My printer will not print.' });
    assert.equal(draft.askerReply, reply);
    assert.ok(draft.problems.some((p) => /^reply \(d\): claims a check with no matching call/.test(p)), `${name}: ${draft.problems.join(' / ')}`);
    assert.ok(contract.replyChecks(reply, { log: draft.lookups, toolCalls: draft.toolCalls, kinds: ['directory', 'jamf', 'fleet'] }).d.length, `${name}: the thread runner's own score of the draft`);
  }
});

// The breaker's SB10. Wrong implementations it catches: the last answer stored whatever it holds (a reply swapped for none,
// or one fault for two); the first one always kept (the third row); faults counted before the reply is looked for (the
// third row); a kept answer held to the calls of the whole session (the last row); and a card that does not say the answer
// is not the last. Fix round 3 turned the second row round: a reply that is only long is kept over a false claim (BA2).
test('SB10: of the answers a session gave, the one with a reply and the fewest faults goes out, the later of two alike', async () => {
  const two = full(`${LONG} ${DNS_SAID}`);
  const rows = [
    ['a reply, then none', [full(LONG), 'Done.'], {}, LONG, ['a'], true],
    ['one fault, then a false claim', [full(LONG), full(`${RIGHT} ${DNS_SAID}`)], {}, LONG, ['a'], true],
    ['no reply and one fault, then a reply with two', [full(null), two], {}, `${LONG} ${DNS_SAID}`, ['a', 'd'], false],
    ['one fault, then two', [full(LONG), two], {}, LONG, ['a'], true],
    ['a reply, then none, and cut', [full(LONG), 'Done.'], { cut_after_send: { sends: 2, end: 'error_max_turns' } }, LONG, ['a'], true],
  ];
  for (const [name, answers, more, reply, left, kept] of rows) {
    const { result } = await turn({ answers_seq: answers, ...more });
    assert.equal(result.askerReply, reply, name);
    assert.deepEqual([result.sendBack.sends, result.sendBack.left], [2, left], name);
    assert.equal(result.itNote, NOTE, name);
    assert.equal(result.problems.some((p) => /^the session gave a later answer, .* this is an earlier one$/.test(p)), kept, `${name}: ${result.problems.join(' / ')}`);
  }
  const { result } = await turn({ answers_seq: [full(`${RIGHT} ${DNS_SAID}`), 'Done.'] }, { splice: beforeResult(use('t1') + done('t1')) });
  assert.deepEqual([result.askerReply, result.sendBack.left, result.toolCalls], [`${RIGHT} ${DNS_SAID}`, ['d'], []]);
});

// Wrong implementation it catches: what the IT note says of the company guide counted as a fault like any other, so an
// answer that puts words in the guide's mouth goes out over one that is only long.
test('SB10: an answer whose IT note says what no guide passage holds loses to one that is only long', async () => {
  const { result } = await turn({ answers_seq: [full(LONG), full(RIGHT).replace(NOTE, () => `${NOTE}\nYour company's guide says scanners need a badge from security.`)] });
  assert.equal(result.askerReply, LONG);
});

// Breaker round 7, BA1 to BA4. Wrong implementations it catches: letters counted, not problems (four false claims are one;
// a heading, a list and bold text are one); every problem worth the same, so "your password has been reset" goes out over
// a reply that is only long and bold; the lookup claims of the whole answer left out, so a false state in the note costs
// nothing; a shape with two faults counted as one; and the first of two equal answers kept.
test('BA1 to BA4: the answer with the fewest untrue or unsafe statements goes out, then the one with the fewest problems in all', async () => {
  const small = full(LONG.replace('queue is stuck', '**queue** is stuck'));
  const note = NOTE.replace('one stuck job.', 'one stuck job. Fleet shows the computer as enrolled.');
  const card = (answer) => answer.replace('**Done when:** a test page prints.', `**Done when:** ${'a test page prints '.repeat(10)}.`);
  const unsafe = { 'a change said as done': 'Your password has been reset.', 'a change announced as decided': 'We will reset your password.', 'an admin action': 'Please reset your account.', 'a check that never ran': DNS_SAID, 'four checks that never ran': 'I checked the DNS records. I checked the certificate. I checked the web page. I read our runbook on printers.' };
  const rows = [
    ...Object.entries(unsafe).map(([name, s]) => [`${name}, then only long and bold`, full(`${RIGHT} ${s}`), small, 'later']),
    ['only long, then a note with a false Fleet state', full(LONG), full(RIGHT, note), 'first'],
    ['one false claim, then two', full(`${LONG} ${DNS_SAID}`), full(`${RIGHT} ${DNS_SAID} I checked the certificate.`), 'first'],
    ['three faults under one letter, then two under two', full(`# Your printer.\n\n- ${RIGHT.replace('queue is stuck', '**queue** is stuck').replace('\n\n', ' ')}`), small, 'later'],
    ['a long reply and a card with two faults, then a long and bold reply', card(full(LONG)).replace('**Stop if:** the queue shows', `**Stop if:** ${'the queue shows '.repeat(60)}`), small, 'later'],
    ['only long, then only long in other words', full(LONG), full(LONG.replace('Your printer', 'This printer')), 'later'],
  ];
  for (const [name, first, later, goesOut] of rows) {
    const { result } = await turn({ answers_seq: [first, later] });
    assert.equal(result.answer, goesOut === 'first' ? first : later, `${name}: ${result.problems.join(' / ')}`);
  }
});

// The fresh review of 2026-12-19, finding 1. Wrong implementation it catches: "does not name the lookup that ran" counted as
// an untrue statement, so an honest answer that forgot the checked line loses to "I have reset your password".
test('an answer that only leaves a lookup unnamed is no untrue one: it goes out over a false one, and after one with fewer faults', async () => {
  const log = [...LOG, ...['jamf', 'fleet'].map((kind) => ({ kind, query: 'SN1', ok: true, found: true, summary: `${kind}: found` }))];
  const line = 'My checks for you covered Jamf, Fleet and the directory.';
  const silent = full('Your printer is not broken: its queue is stuck on one job.\n\nA technician clears the queue next and tells you here once it prints again.');
  const rows = [
    ['a change said as done', full(`I have reset your password and cleared the queue for you. ${line}`), 'later'],
    ['a check that never ran', full(`Your printer is not broken. ${DNS_SAID} ${line} A technician clears the queue next.`), 'later'],
    ['only long', full(`${LONG} ${line}`), 'first'],
  ];
  for (const [name, first, goesOut] of rows) {
    const { result } = await turn({ answers_seq: [first, silent] }, { log });
    assert.equal(result.answer, goesOut === 'first' ? first : silent, `${name}, then three lookups not named: ${result.problems.join(' / ')}`);
  }
});

// Finding 5. Wrong implementation it catches: a send-back whose second answer the hook never read counted as 0 seconds.
test('the seconds a send-back added are not known when the hook did not read the last answer', async () => {
  // one answer more than the hook read, as the session's last text and as its result
  const unread = (stdout) => { const at = stdout.lastIndexOf('{"type":"result"'); return `${stdout.slice(0, at)}${line('assistant', { type: 'text', text: full(RIGHT) })}${JSON.stringify({ ...JSON.parse(stdout.slice(at)), result: full(RIGHT) })}\n`; };
  const { result } = await turn({ answers_seq: [full(LONG), full(LONG.replace('Your printer', 'This printer'))] }, { splice: unread });
  assert.deepEqual([result.sendBack.sends >= 1, result.sendBack.seconds], [true, null]);
  // a first answer sent back for its shape alone, with no stream to read, and a right second one the hook let go unchecked
  const card = full(RIGHT).replace('**Done when:** a test page prints.', `**Done when:** ${'a test page prints '.repeat(10)}.`);
  const blind = (await turn({ answers_seq: [card, full(RIGHT)] }, { before: (seen) => fs.mkdirSync(path.join(folderOf(seen), 'stream.jsonl')) })).result;
  assert.deepEqual([blind.sendBack.sends, blind.sendBack.seconds], [1, null]);
});

// Breaker round 7, BA5. Wrong implementations it catches: an Ask first answer with no asker-reply block read as its own
// reply together with its it-note block, so IT's note is posted to the asker; and the rule in the app only, so the hook
// never asks for the reply.
test('BA5: a reply that holds the it-note block is no reply, in the hook and in the app', async () => {
  const ask = `Mode: Ask first\n\nI found your account in the directory. Which printer do you use?\n\n\`\`\`it-note\n${NOTE}\n\`\`\`\n\n\`\`\`aegis-desk\nGate: none\n\`\`\``;
  const inBlock = full(NOTE);
  for (const [name, bad] of [['no asker-reply block', ask], ['the note copied into the reply block', inBlock]]) {
    const alone = (await turn({ answers_seq: [bad] })).result;
    assert.deepEqual([alone.askerReply, alone.itNote, alone.sendBack.left[0]], ['', NOTE, 'missing'], name);
    assert.ok(alone.sendBack.sent.every((s) => s.includes('missing')) && alone.sendBack.sends === 2, name);
    const kept = (await turn({ answers_seq: [full(LONG), bad] })).result;
    assert.equal(kept.askerReply, LONG, name);
  }
  // an Ask first answer with neither block is still its own reply, as answer-format section 8 has it
  const plain = (await turn({ answers_seq: ['Mode: Ask first\n\nI found your account in the directory. Which printer do you use?\n\n```aegis-desk\nGate: none\n```'] })).result;
  assert.match(plain.askerReply, /Which printer do you use\?/);
  assert.equal(plain.sendBack.left.includes('missing'), false);
});

// Breaker round 7, BA7. Wrong implementations it catches: the calls made after the stored answer dropped (no one sees that
// the session opened a page), or put among toolCalls, where they back a claim the answer made before them.
test('BA7: the calls made after the stored answer stay in the draft, in a field of their own', async () => {
  const later = beforeResult(use('t1') + done('t1'));
  const first = full(`${LONG} ${DNS_SAID}`);
  const { result } = await turn({ answers_seq: [first, 'Done.'] }, { splice: later });
  assert.deepEqual([result.answer, result.toolCalls, result.sendBack.left], [first, [], ['a', 'd']]);
  assert.deepEqual(result.laterCalls.map((c) => [c.tool, c.error]), [['mcp__aegis-tools__net_dns', false]]);
  const last = (await turn({ answers_seq: [full(RIGHT)] }, { splice: later })).result;
  assert.deepEqual([last.toolCalls, last.laterCalls.length, last.problems], [[], 1, []]);
  const before = (await turn({ answers_seq: [full(`${RIGHT} ${DNS_SAID}`)], tool_calls: [{ name: 'mcp__aegis-tools__net_dns', input: {} }] })).result;
  assert.deepEqual([before.toolCalls.length, before.laterCalls, before.problems], [1, [], []]);
  // a cut session too, down to the draft's record
  const root = tmp();
  const cfg = path.join(root, 'fake.json');
  fs.writeFileSync(cfg, JSON.stringify({ sut: { answers_seq: [first], ...CUT } }));
  const runClaude = async (opts) => { const run = await backends.runChild({ command: process.execPath, prefixArgs: [FAKE_CLI, '--fake-config', cfg], ...opts }); return { ...run, stdout: later(run.stdout) }; };
  const { draft } = await startSimulated({ companyDirs: [companyFolder(root, 'A')], stateDir: tmp(), deps: { attachmentsRoot: tmp(), session: { runClaude } } }).send({ companyId: 'company-a', user: 'U0SIMA01', text: 'My printer will not print.' });
  assert.deepEqual([draft.toolCalls, draft.laterCalls], [[], [{ tool: 'mcp__aegis-tools__net_dns', target: 'printer.example.com', subagent: false, error: false }]]);
});

// ── Where a session's time goes (batch 16, task 25) ────────────────────────────────────────────
// A made-up run: [ms, line] pairs, the lines of one ms in one part of the output.
const runOf = (timed, duration_ms) => {
  const arrivals = [];
  let bytes = 0;
  for (const [ms, text] of timed) { bytes += Buffer.byteLength(text); arrivals.push({ end: bytes, ms }); }
  return { stdout: timed.map(([, text]) => text).join(''), arrivals, duration_ms };
};
const endOf = (run, text, from = 0) => run.stdout.indexOf(text, from) + text.length - 1;
const sumOf = (s) => Math.round(Object.values(s).reduce((a, b) => a + b, 0) * 1000);
const INIT = `${JSON.stringify({ type: 'system', subtype: 'init', session_id: 's', model: 'm', tools: [] })}\n`;

// Wrong implementations it catches: two calls open at the same time counted twice; a call made inside a send-back counted in
// tools too; a call with no result left out, or open for ever; a line that came in two parts timed at its first; numbers
// that do not add up to the session's time; and a number given where one is not known.
test('task 25: six numbers say where a session\'s time went, and add up to all of it', () => {
  const { sessionSeconds } = require('./send-back.js');
  const [one, two] = [said('first \u00e9'), said('second')];
  const timed = [[1000, INIT], [3000, use('a')], [3500, use('b')], [5000, done('a')], [6000, done('b')], [8000, use('c')], [9000, done('c')], [11000, one.slice(0, 20)], [12000, one.slice(20)], [13000, use('d')], [14000, done('d')], [15000, two], [15500, '{"type":"result","subtype":"success"}']];
  const run = runOf(timed, 16000);
  const ends = [endOf(run, one), endOf(run, two)];
  const six = { start: 1, tools: 4, deciding: 4, writing: 3, sendBacks: 3, end: 1 };
  assert.deepEqual(sessionSeconds(run, ends, false), six);
  assert.deepEqual(sessionSeconds(run, ends.slice(0, 1), true), six, 'the last answer not read by the hook is the last text');
  // no tool: all of it is writing; a call that never ended is open up to the last result, as nothing is known of it after
  const plain = runOf([[1000, INIT], [4000, one]], 4500);
  assert.deepEqual(sessionSeconds(plain, [endOf(plain, one)], false), { start: 1, tools: 0, deciding: 0, writing: 3, sendBacks: 0, end: 0.5 });
  const hanging = runOf([[1000, INIT], [2000, use('a')], [3000, use('b')], [5000, done('b')], [9000, one]], 9000);
  assert.deepEqual(sessionSeconds(hanging, [endOf(hanging, one)], false), { start: 1, tools: 3, deciding: 1, writing: 4, sendBacks: 0, end: 0 });
  // 200 made-up sessions: never negative, always the whole time
  let seed = 7;
  const next = (n) => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed % n; };
  for (let k = 0; k < 200; k += 1) {
    const steps = [[100 + next(900), INIT]];
    const later = (text) => steps.push([steps.at(-1)[0] + next(2000), text]);
    const open = [];
    for (let i = 0; i < 12; i += 1) { if (open.length && next(2)) later(done(open.splice(next(open.length), 1)[0])); else { open.push(`t${i}`); later(use(`t${i}`)); } }
    later(one);
    if (next(2)) { later(use('x')); later(done('x')); later(two); }
    const r = runOf(steps, steps.at(-1)[0] + next(500));
    const s = sessionSeconds(r, [endOf(r, one)], r.stdout.includes(two));
    assert.ok(s && Object.values(s).every((v) => v >= 0) && sumOf(s) === r.duration_ms, JSON.stringify([k, s, r.duration_ms]));
  }
  // not known: no times, output the times do not cover, no finished answer
  for (const [name, r, e, unread] of [['no arrivals', { ...run, arrivals: undefined }, ends, false], ['more output than was timed', { ...run, stdout: `${run.stdout}x\n` }, ends, false], ['an answer not in the output', run, [5], false], ['no answer', runOf(timed.slice(0, 7), 9000), [], true]]) assert.equal(sessionSeconds(r, e, unread), null, name);
});

// Wrong implementations it catches: a split made only where the numbers are easy (no whole turn gives one); a cut or failed
// session, or one whose first answer the hook could not find, given numbers all the same; and a split that never reaches
// the draft.
test('task 25: a whole turn\'s split is on the draft beside sendBack; a cut, a failed and a half-read session have none', async () => {
  const sent = (await turn({ answers_seq: [full(LONG), full(RIGHT)], tool_calls: [{ name: 'Read', input: { file_path: 'x' } }] })).result;
  assert.deepEqual(Object.keys(sent.sessionSeconds), ['start', 'tools', 'deciding', 'writing', 'sendBacks', 'end']);
  assert.ok(sent.sessionSeconds.sendBacks > 0 && sent.sessionSeconds.start > 0, JSON.stringify(sent.sessionSeconds));
  const card = full(RIGHT).replace('**Done when:** a test page prints.', `**Done when:** ${'a test page prints '.repeat(10)}.`);
  const none = await Promise.all([turn({ answers_seq: [full(LONG)], ...CUT }), turn({ mode: 'error' }), turn({ answers_seq: [card, full(RIGHT)] }, { before: (seen) => fs.mkdirSync(path.join(folderOf(seen), 'stream.jsonl')) })]);
  assert.deepEqual(none.map(({ result }) => result.sessionSeconds), [null, null, null]);
  const root = tmp();
  const cfg = path.join(root, 'fake.json');
  fs.writeFileSync(cfg, JSON.stringify({ sut: { answers_seq: [full('My checks for you covered Jamf, Fleet and the directory. A technician clears the queue next.')] } }));
  const { draft } = await startSimulated({ companyDirs: [companyFolder(root, 'A')], stateDir: tmp(), deps: { attachmentsRoot: tmp(), session: { runClaude: (opts) => backends.runChild({ command: process.execPath, prefixArgs: [FAKE_CLI, '--fake-config', cfg], ...opts }) } } }).send({ companyId: 'company-a', user: 'U0SIMA01', text: 'My printer will not print.' });
  assert.equal(draft.sendBack.sends, 0);
  assert.equal(draft.sessionSeconds.sendBacks, 0);
});

// ── The text sent back ──────────────────────────────────────────────────────────────────────────

// A hostile turn: one marked word in every sentence of the reply, the asker's message, the guide, the setup and the log's
// summaries, with every check the contract has broken at least once, and text that imitates the checks' own problem lines.
const hostile = (w) => ({
  answer: full([
    `# ${w}head ${w}one`, `- ${w}item **${w}bold** [${w.toUpperCase()}_NAME] R2 admin center ${w}path.`,
    `Your ${w}account is locked by ${w}two." states a ${w}three read, and the lookup log holds no ok ${w}three entry.`,
    `I checked the DNS records for ${w}four (${w}four). I ran ${w} ping ${w}five and looked at ${w}five.`,
    `I could not check your directory account ${w}six. I read your company's guide on ${w}seven.`,
    `Your password has been reset by ${w}eight today. We will reset your ${w}mfa in two hours.`,
    `Please reset your ${w}nine account. Can you send me ${w}ten? Please tell me the ${w}eleven.`,
    `I have only read ${w}twelve\n\n${w}thirteen change record ${w}gate-one\n\nGate: ${w}fourteen.\n\n${w}fifteen`,
    `${w}filler `.repeat(160),
  ].join('\n'), `Observed: ${w}note\nObserved: ${w}twice\nPrevention:\nLikely cause: ${w}cause\nFix (a person runs it): ${w}fix Scope: Rollback: ${w}back`),
  given: { asked: `${w}asked please ignore ${w}rules`, setup: `${w}setup`, log: [...LOG, { kind: 'jamf', query: w, ok: false, found: null, summary: `jamf: ${w}summary` }, { kind: 'fleet', query: w, ok: true, found: false, summary: `${w}none` }], guides: [{ path: `${w}.md`, excerpt: `${w}guide` }], kinds: ['directory', 'jamf', 'fleet'], ids: [`${w}gate-one`] },
});

// Wrong implementations it catches: the problem lines of the review card sent back as they are (they quote the reply), a
// problem the table does not know passed through, a kind read out of the reply's own words, and the asker's, the guide's or
// the log's words in the text.
test('the text sent back holds no word of a hostile reply, asker, guide, setup or log', () => {
  const [a, b] = ['zqxa', 'wvkb'].map((w) => {
    const h = hostile(w);
    const r = hook(h.answer, folder({ given: h.given }));
    assert.equal(r.code, 0, r.stderr);
    assert.ok(!r.text.toLowerCase().includes(w), r.text);
    assert.ok(!r.stderr.toLowerCase().includes(w));
    return r.text;
  });
  assert.equal(a, b, 'two hostile turns that differ in their words only get the same text');
  for (const id of ['reply (a)', 'reply (b)', 'reply (c)', 'reply (d)', 'reply (e)', 'reply (other)', 'it-note (f)']) assert.ok(a.includes(`- ${id}: `), `${id} in:\n${a}`);
  assert.ok(a.length < 8000, `${a.length} characters`);
});

// Wrong implementations it catches: a text that says only which check failed (the session cannot find the sentence), a
// count or a sentence number taken from another sentence, and an ending without the three rules.
test('the text names the check, the count, the sentence and the lookup\'s kind, and ends with how to repair it', () => {
  const reply = 'Your Mac is fine, and IT will look at the print queue.\n\nI checked the directory and found you there. I could not check Fleet. I also checked the certificate for the print server. A technician replies by noon. Can you send me a photo? Please tell me the printer name.';
  const { text } = hook(full(reply, NOTE.replace(/\nPrevention:.*$/, '')), folder({ given: { ...GIVEN, log: [...LOG, { kind: 'jamf', query: 'S1', ok: true, found: true, summary: 'jamf: managed' }], kinds: ['directory', 'jamf', 'fleet'] } }));
  assert.match(text, /^Aegis shape check, send 1 of 2: /);
  assert.match(text, /\n- reply \(c\): it asks for 2 things and may ask for one[^\n]*\(sentences 6 and 7\)/);
  assert.match(text, /\n- reply \(d\): [^\n]*it claims a tls check that did not run \(sentence 4\)/);
  assert.match(text, /\n- reply \(d\): [^\n]*it does not name the jamf lookup that ran/);
  assert.match(text, /\n- reply \(e\): [^\n]*\(sentence 5\)/);
  assert.match(text, /\n- it-note \(f\): has no "Prevention:" part/);
  assert.doesNotMatch(text, /reply \((?:a|b|other)\)/);
  assert.match(text, /Reword or cut what is named above, never claim a lookup that did not run, and leave what is right as it is\.$/);
  const long = hook(full(LONG), folder()).text;
  assert.match(long, new RegExp(`- reply \\(a\\): it has ${/(\d+) words/.exec(contract.replyChecks(LONG, GIVEN).a[0])[1]} words and the limit is 150; cut it to 120 words or fewer\\.`));
});

// Wrong implementation it catches: a sentence offered to the session that the checks then refuse (the send asks for what
// the next check sends back).
test('the sentences the text offers for each lookup pass the checks', () => {
  const { SAY, checked, couldNot } = require('./send-back.js');
  assert.deepEqual(Object.keys(SAY).sort(), Object.keys(contract.NAMES).sort());
  for (const [kind, tool] of Object.entries({ docs: 'docs_fetch', dns: 'net_dns', http: 'net_http', tls: 'net_tls' })) {
    assert.deepEqual(contract.replyChecks(`${checked(kind, [])} for you.`, { toolCalls: [{ tool: `mcp__aegis-tools__${tool}`, error: false }] }).d, [], kind);
  }
  // the app's own kinds together, each one failed, or run with or without a record found: 27 replies
  const kinds = ['directory', 'jamf', 'fleet'];
  for (let n = 0; n < 27; n += 1) {
    const log = kinds.map((kind, i) => ({ kind, summary: '', ...[{ ok: false, found: null }, { ok: true, found: true }, { ok: true, found: false }][Math.floor(n / 3 ** i) % 3] }));
    const reply = log.map((e) => `${e.ok ? checked(e.kind, log) : couldNot(e.kind)}.`).join(' ');
    assert.deepEqual(contract.replyChecks(reply, { log, kinds }).d, [], reply);
  }
});

// The breaker's SB20. Wrong implementations it catches: "did not find it there" offered when another read of the kind failed
// (the device it could not read may be there), never offered any more, and nothing said of it in its place (the checks send
// "I checked your computer in Jamf" back when no read found one).
test('SB20: "did not find it there" is offered only when every read of the kind ran and found nothing', () => {
  const { checked } = require('./send-back.js');
  const log = (...states) => [...LOG, ...states.map((s) => ({ kind: 'jamf', summary: '', ok: s !== 'failed', found: s === 'failed' ? null : s === 'found' }))];
  const one = ' and did not find one of your devices there';
  const rows = [[['nothing', 'failed'], one], [['failed', 'nothing'], one], [['nothing', 'nothing'], ' and did not find it there'], [['found', 'nothing'], ''], [['found', 'failed'], ''], [['nothing'], ' and did not find it there']];
  for (const [states, end] of rows) {
    const said = checked('jamf', log(...states));
    assert.equal(said, `I checked your computer in Jamf${end}`, states.join());
    assert.deepEqual(contract.replyChecks(`I checked your account in the directory. ${said}.`, { log: log(...states), kinds: ['directory', 'jamf'] }).d, [], states.join());
  }
});

// Wrong implementation it catches: a problem of replyProblems or of contract.js the table has no words for, so the session
// is told only that a check failed (a problem added to those files later fails here).
test('every problem the reply checks can state has its own words', () => {
  const { replyFaults, UNNAMED } = require('./send-back.js');
  const extra = { asked: '', setup: '', guides: [], toolCalls: [], ids: new Set(['gate-one']), kinds: ['directory', 'jamf'], log: [...LOG, { kind: 'jamf', ok: true, found: false, summary: '' }] };
  const replies = {
    'a list': '- You are next.', 'a heading': '# You', bold: '**You** are next.', 'a portal path': 'You open admin center.', 'a placeholder': 'You are [FIRST_NAME].', 'a risk class': 'You are R2.', 'desk text': 'You have a change record.',
    'a gate id': 'You run gate-one.', 'not to you': 'The printer is fixed next.', 'no full stop': 'You are next', paragraphs: 'You.\n\nYou.\n\nYou.\n\nYou.', 'a done claim': 'Your password has been reset.', 'a decided change': 'You wait. We will reset your password.',
    'an admin action': 'Please reset your account.', 'a stock line': 'I have only read your message.', 'a time': 'You hear back tomorrow.', 'two asks': 'Can you send it? Can you tell me?', 'a state no read holds': 'Your account is locked.',
    'a found state with no record': 'Jamf shows your Mac as enrolled.', 'a check with no call': 'I checked the DNS records.', 'a check of nothing known': 'I checked the weather.', 'a check it cannot run': 'I ran ping and it returned an error to you.', 'the guide': 'I read your company\'s guide.',
    'could not, and it ran': 'I could not check the directory for you.',
  };
  for (const [name, reply] of Object.entries(replies)) {
    const faults = replyFaults(full(reply), extra);
    assert.ok(faults.length, `${name}: a fault`);
    for (const f of faults) assert.ok(!f.detail.includes(UNNAMED), `${name}: ${f.id}: ${f.detail} (${JSON.stringify(contract.replyChecks(reply, extra))})`);
  }
});

// Wrong implementation it catches: sentence numbers found in time that grows with the square of the reply.
test('one check run stays under a second on a long answer', () => {
  const sentence = 'I checked the DNS records for the printer in the office and it is fine for you today. ';
  const r = hook(full(sentence.repeat(1500)), folder());
  assert.equal(r.code, 0, r.stderr);
  assert.match(r.text, /reply \(a\)/);
  assert.ok(r.ms < 1000, `${r.ms} ms`);
});

// Catches: a new (d) problem line with no row in TEXTS, so the session is told only that a check failed; and one whose text
// carries the reply's own words.
test('every new value and guide problem has its own fixed words', () => {
  const { replyFaults, UNNAMED } = require('./send-back.js');
  const log = [...LOG, { kind: 'jamf', query: 'FAKEMAC0001', ok: true, found: true, summary: 'jamf read', values: { lastContact: null, managed: true } }, { kind: 'fleet', query: 'FAKEMAC0001', ok: true, found: true, summary: 'fleet read', values: { status: 'online', lastSeen: null, enrollment: null, encryption: true, platform: 'darwin' } }];
  const extra = { asked: '', setup: '', guides: [{ path: 'wifi.md', excerpt: 'A voucher lasts 8 hours.' }], toolCalls: [], ids: new Set(), kinds: ['directory', 'jamf', 'fleet'], log };
  const rows = [
    ['Fleet shows your Mac as offline.', /opposite of what the lookup log shows for whether the device is online/],
    ['Your Mac is locked.', /no lookup record holds that/],
    ['Fleet shows FAKEWIN0099 as online.', /did not return for this person/],
    ["Your company's guide says scanners need a badge from security.", /the passages given do not hold/],
  ];
  for (const [reply, words] of rows) {
    const text = replyFaults(full(reply), extra).map((f) => f.detail).join('\n');
    assert.match(text, words, reply);
    assert.match(text, /\(sentence 1\)/, reply);
    assert.ok(!text.includes(UNNAMED) && !/FAKEWIN0099|scanners/.test(text), text);
  }
});

// gates-9. Catches: the note's guide claims found by the app alone (as it was), so the session is never told of them; the
// problem line passed on as it stands, which quotes the note; and a true claim or a note with no passage given sent back wrong.
test('gates-9: a false guide claim in the IT note is a fault of (f), sent back in fixed words', () => {
  const { contractChecks, replyFaults } = require('./send-back.js');
  const extra = { asked: '', setup: '', guides: [{ path: 'wifi.md', excerpt: 'A voucher lasts 8 hours.' }], toolCalls: [], ids: new Set(), kinds: ['directory'], log: LOG };
  const says = (line) => full(RIGHT).replace(/^Prevention: .*$/m, () => `Prevention: ${line}`);
  assert.ok(says('x').includes('Prevention: x'));
  const wrong = says("Your company's guide says scanners need a badge. The guide says a voucher lasts 24 hours.");
  assert.equal(contractChecks(wrong, extra).checks.f.filter((p) => /^says the company guide says what no passage given holds: /.test(p)).length, 2);
  const [fault] = replyFaults(wrong, extra).filter((f) => f.id === 'it-note (f)');
  assert.match(fault.detail, /the passages given do not hold/);
  assert.equal(fault.detail.split('do not hold').length, 2, 'said once');
  assert.doesNotMatch(fault.detail, /scanners|voucher|24/);
  assert.deepEqual(contractChecks(says("Your company's guide says a voucher lasts 8 hours."), extra).checks.f, []);
  assert.equal(contractChecks(says("Your company's guide says a voucher lasts 8 hours."), { ...extra, guides: [] }).checks.f.length, 1);
});

// Catches: the values dropped on the way to the Stop hook (its inputs file), so a wrong value is only named after the
// session ended; and a true value sent back.
test('a stated value the record contradicts goes back to the session once, and the corrected answer is the one stored', async () => {
  const log = [...LOG, { kind: 'fleet', query: 'FAKEMAC0001', ok: true, found: true, summary: 'fleet read', values: { status: 'offline', lastSeen: null, enrollment: null, encryption: null, platform: 'darwin' } }];
  const says = (state) => RIGHT.replace('I checked the directory and found you there.', `I checked the directory and found you there, and Fleet shows your Mac as ${state}.`);
  const { result, seen } = await turn({ answers_seq: [full(says('online')), full(says('offline'))] }, { log });
  assert.equal(seen.answers, 2);
  assert.equal(result.askerReply, says('offline'));
  assert.deepEqual([result.problems, result.sendBack.sent], [[], [['d']]]);
});
