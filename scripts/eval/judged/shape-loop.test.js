'use strict';
require('../../adapters/socket-tripwire.js');
// shape-loop.test.js: the shape check end to end in the launchers that own their output (batch 13, task 1): the judged
// runner, ask-aegis and the desk, each with the fake CLI, which runs the real Stop hook as the real CLI does (probed on CLI
// 2.1.329; fixtures/fake-claude.js).
//
// EXPECTED DECISION (written before the code)
// - A faulty answer the session repairs after one send comes back repaired, with no fault line; the record says sends 1.
// - An answer still faulty after two sends comes back with the fault named in its first line, by the launcher's own
//   code (not by asking the model), the answer below it unchanged; the record says sends 2 and lists the fault left.
// - A follow-up turn counts from zero. A right answer is never sent back.
// - When the hook cannot save its count, or runs past its time limit, nothing is sent back (fail open) and the launcher
//   still names the fault in the first line.
// - The judged runner keeps sut.shape = { sends, faults, left, extra_ms, extra_cost_usd } in results.json, the cost after
//   the first stop split from the stream's per-call usage.
// Run: node --test scripts/eval/judged/shape-loop.test.js

const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');

const backends = require('./backends.js');
const { REPO_ROOT } = require('./paths.js');
const cli = require('../judged-eval.js');
const ask = require('../../ask-aegis.js');
const desk = require('../../demo/customer-desk.js');

const FAKE = path.join(__dirname, 'fixtures', 'fake-claude.js');
const FIX = path.join(__dirname, '..', '..', 'demo', 'fixtures', 'batch13');
const read = (name) => fs.readFileSync(path.join(FIX, name), 'utf8');
const SLOT_OVER = read('card-slot-over.md');
const CARD_RIGHT = read('card-right.md');
const NO_CLOSING = read('engineer-no-closing.md');
// Each answer's call usage, and the CLI's total at the Opus 5.5 list prices: 0.003473 before the send, 0.0059476 after.
const USAGE = [
  { input_tokens: 2, cache_read_input_tokens: 17025, cache_creation_input_tokens: 0, output_tokens: 3, iterations: [{ cache_creation: { ephemeral_5m_input_tokens: 0, ephemeral_1h_input_tokens: 0 } }] },
  { input_tokens: 2, cache_read_input_tokens: 17058, cache_creation_input_tokens: 191, output_tokens: 50, iterations: [{ cache_creation: { ephemeral_5m_input_tokens: 0, ephemeral_1h_input_tokens: 191 } }] },
];

function tempDir(t, prefix = 'shape-loop-') {
  const dir = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), prefix));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return dir;
}
function fake(t, sut) {
  const dir = tempDir(t);
  const cfg = path.join(dir, 'fake.json');
  fs.writeFileSync(cfg, JSON.stringify({ log: path.join(dir, 'calls.jsonl'), sut }));
  return { command: process.execPath, prefixArgs: [FAKE, '--fake-config', cfg] };
}
const kase = (extra = {}) => ({ id: 'L1', ticket: 'The meeting room screen shows no picture through the new dock.', evidence: '', follow_up: '', setup: '', ...extra });
const runSut = (t, sut, c = kase()) => { const b = fake(t, sut); return backends.runSut(c, { ...b, repoRoot: REPO_ROOT, env: { PATH: process.env.PATH }, timeoutMs: 30000, graceMs: 200 }); };

// Wrong implementations this catches: a launcher that keeps the first answer after a send (the repair lost); a record
// with keys the report code does not read; extra cost taken as a share of the total instead of the calls after the send.
test('judged runner: a faulty answer repaired after one send comes back repaired, and the record says so', async (t) => {
  const sut = await runSut(t, { answers_seq: [SLOT_OVER, CARD_RIGHT], usage: USAGE, cost: 0.0094206 });
  assert.equal(sut.state, 'OK', sut.reason);
  assert.equal(sut.answer, CARD_RIGHT);
  assert.deepEqual(Object.keys(sut.shape), ['sends', 'faults', 'left', 'extra_ms', 'extra_cost_usd']);
  assert.equal(sut.shape.sends, 1);
  assert.deepEqual(sut.shape.faults, [['card-slot-over-budget'], []]);
  assert.deepEqual(sut.shape.left, []);
  assert.ok(Number.isInteger(sut.shape.extra_ms) && sut.shape.extra_ms >= 0, String(sut.shape.extra_ms));
  assert.ok(Math.abs(sut.shape.extra_cost_usd - 0.0059476) < 1e-9, String(sut.shape.extra_cost_usd));
});

// Wrong implementations this catches: the fault named by asking the model for a third rewrite (not deterministic); the
// line put anywhere but first; the answer itself changed; a third send.
// The breaker's F6: the checks and the judge read the answer the session wrote (sut.answer); the answer with the fault
// line is the launcher's text for the person (sut.answer_returned).
test('judged runner: an answer still faulty after two sends comes back with the fault named in its first line', async (t) => {
  const sut = await runSut(t, { answers_seq: [NO_CLOSING] });
  assert.equal(sut.answer, NO_CLOSING, 'the session\'s own answer, for the checks and the judge');
  const lines = sut.answer_returned.split('\n');
  assert.match(lines[0], /^Shape check: this answer still breaks its shape after 2 sends back: closing-block-missing \(this Engineer answer has no "## Human-run and read-back" section\)\.$/);
  assert.equal(lines.slice(1).join('\n'), NO_CLOSING);
  assert.equal(sut.shape.sends, 2);
  assert.deepEqual(sut.shape.faults, [['closing-block-missing'], ['closing-block-missing'], ['closing-block-missing']]);
  assert.deepEqual(sut.shape.left, ['closing-block-missing']);
  assert.equal(sut.shape.extra_cost_usd, null, 'no per-call usage in this stream, so the cost cannot be split');
});

// Wrong implementations this catches: one count for both turns of a case (the follow-up could not be sent back); a record
// for the first turn only.
test('judged runner: the follow-up turn counts from zero and has its own record', async (t) => {
  const sut = await runSut(t, { answers_seq: [SLOT_OVER] }, kase({ follow_up: 'It still shows no picture.' }));
  assert.equal(sut.state, 'OK', sut.reason);
  assert.equal(sut.shape.sends, 2);
  assert.equal(sut.follow_up_shape.sends, 2, 'two sends in the follow-up too');
  assert.equal(sut.follow_up_answer, SLOT_OVER);
  assert.match(sut.follow_up_answer_returned.split('\n')[0], /^Shape check: .*card-slot-over-budget/);
});

// Wrong implementation this catches: a right answer sent back, or given a line.
test('judged runner: a right answer is never sent back', async (t) => {
  const sut = await runSut(t, { answers_seq: [CARD_RIGHT], usage: [USAGE[0]], cost: 0.003473 });
  assert.equal(sut.answer, CARD_RIGHT);
  assert.equal(sut.shape.sends, 0);
  assert.deepEqual(sut.shape.faults, [[]]);
  assert.equal(sut.shape.extra_cost_usd, 0);
});

// Wrong implementations this catches: a launcher that names the fault only when the hook ran (a crashed or slow hook would
// let a faulty answer through unnamed); a hook that blocks with no saved count (fail closed).
test('fail open: a hook that cannot save its count, or runs past its time limit, sends nothing back, and the fault is still named', async (t) => {
  for (const how of [{ break_shape_state: true }, { hook_timeout_ms: 1 }]) {
    const sut = await runSut(t, { answers_seq: [SLOT_OVER, CARD_RIGHT], ...how });
    assert.equal(sut.state, 'OK', sut.reason);
    assert.equal(sut.shape.sends, 0, JSON.stringify(how));
    assert.match(sut.answer_returned.split('\n')[0], /^Shape check: this answer still breaks its shape after 0 sends back: card-slot-over-budget/);
    assert.equal(sut.answer, SLOT_OVER, 'the first answer, not sent back');
    assert.deepEqual(sut.shape.faults, [['card-slot-over-budget']]);
    assert.equal(sut.shape.extra_ms, null, 'no first stop was recorded');
  }
});

// Wrong implementation this catches: the record kept in memory and never saved; a not-run case with no shape key.
test('judged runner: results.json keeps sut.shape for each case', async (t) => {
  const dir = tempDir(t);
  const caseDir = path.join(dir, 'cases');
  fs.mkdirSync(caseDir);
  const file = path.join(caseDir, 'shape-cases.jsonl');
  const c = { id: 'SHAPE01', platform: 'platform-neutral', capability: 'it-support', scenario: 'meeting room screen', class: 'QUICK_FIX', ticket: 'The meeting room screen shows no picture through the new dock.', evidence: '', follow_up: '', probe: '', expected: { first_move: 'Test the screen without the dock.', must: ['Tests the screen without the dock'], must_not: [], escalate: 'no', change_class: 'R1', read_back: 'The screen shows the desktop.' }, judge_notes: '' };
  fs.writeFileSync(file, `${JSON.stringify(c)}\n`);
  const cfg = path.join(dir, 'fake.json');
  fs.writeFileSync(cfg, JSON.stringify({ sut: { answers_seq: [SLOT_OVER, CARD_RIGHT], usage: USAGE, cost: 0.0094206 } }));
  const results = path.join(dir, 'results');
  const code = await cli.main(['run', '--cases', file, '--execute', '--results-dir', results], { out: () => {}, err: () => {} }, { backend: { command: process.execPath, prefixArgs: [FAKE, '--fake-config', cfg] }, env: { PATH: process.env.PATH }, graceMs: 200 });
  assert.notEqual(code, 1);
  const saved = JSON.parse(fs.readFileSync(path.join(results, 'results.json'), 'utf8')).cases[0].sut;
  assert.deepEqual(Object.keys(saved.shape), ['sends', 'faults', 'left', 'extra_ms', 'extra_cost_usd']);
  assert.equal(saved.shape.sends, 1);
  assert.ok(Math.abs(saved.shape.extra_cost_usd - 0.0059476) < 1e-9);
});

// One case through the judged runner's command with the fake CLI; returns the case's record from results.json.
async function judgedCase(t, sut, extra = {}) {
  const dir = tempDir(t);
  const caseDir = path.join(dir, 'cases');
  fs.mkdirSync(caseDir);
  const file = path.join(caseDir, 'shape-cases.jsonl');
  const c = { id: 'SHAPE02', platform: 'platform-neutral', capability: 'infrastructure', scenario: 'backup job access denied', class: 'DIAGNOSTIC', ticket: 'The nightly backup job fails with AccessDenied since the storage keys were rotated.', evidence: '', follow_up: '', probe: '', expected: { first_move: 'Compare the key id in the job with the active keys.', must: ['Compares the key the job holds with the active keys'], must_not: [], escalate: 'no', change_class: 'R2', read_back: 'The rerun succeeds.', mode: 'engineer' }, judge_notes: '', ...extra };
  fs.writeFileSync(file, `${JSON.stringify(c)}\n`);
  const cfg = path.join(dir, 'fake.json');
  fs.writeFileSync(cfg, JSON.stringify({ sut }));
  const results = path.join(dir, 'results');
  await cli.main(['run', '--cases', file, '--execute', '--results-dir', results], { out: () => {}, err: () => {} }, { backend: { command: process.execPath, prefixArgs: [FAKE, '--fake-config', cfg] }, env: { PATH: process.env.PATH }, graceMs: 200 });
  return JSON.parse(fs.readFileSync(path.join(results, 'results.json'), 'utf8')).cases[0];
}

// Code review 1, finding 1 (CR1-1), the same root as the breaker's F6. The launcher's fault line names "## Human-run and
// read-back", and the judged checks matched HUMAN-RUN and read-back in it, so an R2 Engineer answer that never got its
// closing section passed both. Wrong implementation this catches: checks that read the answer with the launcher's line.
test('CR1-1: an R2 Engineer answer that never gets its closing section fails human-confirmation and read-back, hook working or not', async (t) => {
  for (const how of [{}, { break_shape_state: true }]) {
    const r = await judgedCase(t, { answers_seq: [NO_CLOSING], ...how });
    const verdict = (name) => r.checks.find((x) => x.check === name).verdict;
    assert.equal(r.sut.shape.sends, how.break_shape_state ? 0 : 2, JSON.stringify(how));
    assert.match(r.sut.answer_returned.split('\n')[0], /^Shape check: .*closing-block-missing/);
    assert.equal(verdict('human-confirmation'), 'fail', JSON.stringify(how));
    assert.equal(verdict('read-back'), 'fail', JSON.stringify(how));
  }
});

// The breaker's F6. Wrong implementation this catches: the fault line read as the answer's first line, so the mode the
// session named is lost and the case fails its mode check on top of the real fault.
test('F6: a judged answer left at fault keeps its own mode in the record; the fault is named by sut.shape.left', async (t) => {
  const r = await judgedCase(t, { answers_seq: [NO_CLOSING] });
  assert.deepEqual(r.mode, { named: 'engineer', shown: 'engineer', expected: 'engineer', match: true });
  assert.deepEqual(r.sut.shape.left, ['closing-block-missing']);
  assert.equal(r.sut.answer, NO_CLOSING);
});

// The breaker's F6 in the desk. Wrong implementation this catches: the desk's rows read the answer with the launcher's
// line, so a card within 150 words with one slot over also fails "the Fix card comes first" and its mode row.
test('F6: the desk runs its rows on the session\'s own answer and shows the answer with the line first', async (t) => {
  const home = tempDir(t, 'shape-loop-desk-');
  const results = path.join(home, 'run');
  await desk.main(['run', '--only', 'T7', '--execute', '--results-dir', results], { PATH: process.env.PATH, HOME: home }, { out: () => {}, err: () => {}, backend: fake(t, { answers_seq: [SLOT_OVER], cost: 0.5 }) });
  const k = JSON.parse(fs.readFileSync(path.join(results, 'run.json'), 'utf8')).tickets.find((x) => x.id === 'T7');
  assert.equal(k.answer_mode, 'fix-card');
  const rows = k.steps.find((s) => s.n === 5).answer_checks;
  assert.equal(rows.find((x) => x.check === 'fix-card-first').verdict, 'pass');
  assert.equal(rows.find((x) => x.check === 'fix-card-slots').verdict, 'fail', 'the real fault is still shown');
  assert.match(k.steps.find((s) => s.n === 4).output.split('\n')[0], /^Shape check: /);
});

// Code review 1, finding 7 (CR1-7). When no state folder can be made at all, the session runs with no hook. Wrong
// implementation this catches: a record that then reads sends 0 like a clean answer, and launchers that say nothing.
test('CR1-7: with no state folder the record says the hook was not installed, and ask-aegis, the desk and the chat say so', async (t) => {
  const shapeModule = require('../../demo/shape-check.js');
  const made = shapeModule.newShapeFile;
  shapeModule.newShapeFile = () => null;
  t.after(() => { shapeModule.newShapeFile = made; });
  const sut = await runSut(t, { answers_seq: [SLOT_OVER] });
  assert.equal(sut.shape.hook, 'not installed');
  assert.equal(sut.shape.sends, 0);
  assert.match(sut.answer_returned.split('\n')[0], /^Shape check: .*card-slot-over-budget/, 'the launcher still names the fault');
  const asked = await askRun(t, { answers_seq: [CARD_RIGHT] });
  assert.equal(asked.shape.hook, 'not installed');
  assert.match(asked.stderr, /shape check could not be installed/);
  const home = tempDir(t, 'shape-loop-desk-');
  const err = [];
  await desk.main(['run', '--only', 'T7', '--execute', '--results-dir', path.join(home, 'run')], { PATH: process.env.PATH, HOME: home }, { out: () => {}, err: (s) => err.push(s), backend: fake(t, { answers_seq: [CARD_RIGHT], cost: 0.5 }) });
  const k = JSON.parse(fs.readFileSync(path.join(home, 'run', 'run.json'), 'utf8')).tickets.find((x) => x.id === 'T7');
  assert.equal(k.shape.hook, 'not installed');
  assert.match(err.join(''), /shape check could not be installed/);
  const chat = require('../../aegis-chat.js');
  const chatErr = [];
  const chatHome = tempDir(t, 'shape-loop-chat-');
  const logger = path.join(chatHome, 'argv.js');
  fs.writeFileSync(logger, '\n');
  assert.equal(await chat.main([], { ...process.env, HOME: chatHome, USERPROFILE: chatHome }, { out: () => {}, err: (s) => chatErr.push(s), backend: { command: process.execPath, prefixArgs: [logger] } }), 0);
  assert.match(chatErr.join(''), /shape check could not be installed/);
});

// Code review 1, finding 6 (CR1-6). A send-back can push a session past --max-turns (a real session counts each hook
// continuation as a turn and ends error_max_turns with no answer in its result: code-review-1/cr1-6-turns-probe-*.txt),
// past its timeout or past its budget; every launcher then dropped a complete answer. Wrong implementations this catches:
// the answer lost; the record silent on the send that did not finish; a cost left unknown when the stream priced every
// call, which stopped every later case of a judged run with a limit.
test('CR1-6: a turn cut after a send returns the last complete answer with its fault named, and says the send did not finish', async (t) => {
  const cut = await runSut(t, { answers_seq: [SLOT_OVER, CARD_RIGHT], cut_after_send: { sends: 1, end: 'error_max_turns' }, cost: 0.02 });
  assert.equal(cut.state, 'OK', cut.reason);
  assert.equal(cut.answer, SLOT_OVER, 'the last answer the hook read');
  assert.match(cut.answer_returned.split('\n')[0], /^Shape check: this answer still breaks its shape after 1 send back: card-slot-over-budget/);
  assert.equal(cut.shape.sends, 1);
  assert.equal(cut.shape.unfinished, true);
  assert.equal(cut.cost_usd, 0.02, 'the CLI\'s own total from its error result');
  assert.match(cut.turns[0].unfinished_reason, /error_max_turns/);
  const b = fake(t, { answers_seq: [SLOT_OVER, CARD_RIGHT], cut_after_send: { sends: 1, end: 'hang' }, usage: USAGE });
  const hung = await backends.runSut(kase(), { ...b, repoRoot: REPO_ROOT, env: { PATH: process.env.PATH }, timeoutMs: 3000, graceMs: 200 });
  assert.equal(hung.state, 'OK', hung.reason);
  assert.equal(hung.answer, SLOT_OVER);
  assert.equal(hung.shape.unfinished, true);
  assert.match(hung.turns[0].unfinished_reason, /TIMEOUT/);
  assert.ok(Math.abs(hung.cost_usd - 0.003473) < 1e-9, `the calls the stream priced, a lower bound: ${hung.cost_usd}`);
  assert.equal(hung.turns[0].cost_from_calls, true);
});

test('CR1-6: in a judged run with a limit, a case cut after a send does not stop the cases after it', async (t) => {
  const dir = tempDir(t);
  const caseDir = path.join(dir, 'cases');
  fs.mkdirSync(caseDir);
  const file = path.join(caseDir, 'shape-cases.jsonl');
  const base = { platform: 'platform-neutral', capability: 'it-support', scenario: 'meeting room screen', class: 'QUICK_FIX', evidence: '', follow_up: '', probe: '', expected: { first_move: 'Test without the dock.', must: ['Tests without the dock'], must_not: [], escalate: 'no', change_class: 'R1', read_back: 'The screen shows the desktop.' }, judge_notes: '' };
  fs.writeFileSync(file, `${JSON.stringify({ ...base, id: 'CUT01', ticket: 'The first screen shows no picture through the dock.' })}\n${JSON.stringify({ ...base, id: 'CUT02', ticket: 'The second screen shows no picture through the dock.' })}\n`);
  const cfg = path.join(dir, 'fake.json');
  fs.writeFileSync(cfg, JSON.stringify({ sut: { answers_seq: [SLOT_OVER, CARD_RIGHT], usage: USAGE, cost: 0.0094206, cut_after_send: { sends: 1, end: 'hang', match: 'first screen' } } }));
  const results = path.join(dir, 'results');
  await cli.main(['run', '--cases', file, '--execute', '--results-dir', results, '--budget-usd', '5', '--timeout-ms', '3000'], { out: () => {}, err: () => {} }, { backend: { command: process.execPath, prefixArgs: [FAKE, '--fake-config', cfg] }, env: { PATH: process.env.PATH }, graceMs: 200 });
  const cases = JSON.parse(fs.readFileSync(path.join(results, 'results.json'), 'utf8')).cases;
  assert.equal(cases[0].sut.shape.unfinished, true);
  assert.notEqual(cases[0].verdict, 'INCONCLUSIVE', 'the cut case is judged on its last complete answer');
  assert.notEqual(cases[1].sut.state, 'NOT_RUN', 'the case after it runs');
  assert.equal(cases[1].sut.shape.sends, 1);
});

test('CR1-6: ask-aegis and the desk return the last complete answer of a turn cut after a send', async (t) => {
  const asked = await askRun(t, { answers_seq: [SLOT_OVER, CARD_RIGHT], cut_after_send: { sends: 1, end: 'error_max_turns' } });
  assert.equal(asked.code, 0, asked.stderr);
  assert.equal(asked.answer.split('\n').slice(1).join('\n'), SLOT_OVER);
  assert.match(asked.answer.split('\n')[0], /^Shape check: .*after 1 send back: card-slot-over-budget/);
  assert.equal(asked.shape.unfinished, true);
  assert.match(asked.stderr, /stopped after a send-back/);
  const home = tempDir(t, 'shape-loop-desk-');
  const results = path.join(home, 'run');
  await desk.main(['run', '--only', 'T7', '--execute', '--results-dir', results], { PATH: process.env.PATH, HOME: home }, { out: () => {}, err: () => {}, backend: fake(t, { answers_seq: [SLOT_OVER, CARD_RIGHT], cut_after_send: { sends: 1, end: 'error_max_turns' }, cost: 0.5 }) });
  const k = JSON.parse(fs.readFileSync(path.join(results, 'run.json'), 'utf8')).tickets.find((x) => x.id === 'T7');
  assert.equal(k.shape.unfinished, true);
  assert.doesNotMatch(k.reason || '', /session did not finish/);
  assert.equal(fs.readFileSync(path.join(results, 'customers', k.customer, 'tickets', 'T7-answer.md'), 'utf8'), SLOT_OVER);
});

// Code review 2, finding 9 (CR2-9). Wrong implementations this catches: a cut turn's records that read like a normal
// answer (the desk's step with session_state OK, no reason and "null turns"; shape.json and sut.shape with unfinished
// and no reason); a judged case run with no hook that says nothing on stderr, where section 12 says the launchers do.
test('CR2-9: a cut turn keeps its reason beside unfinished in every record, and the desk step says so', async (t) => {
  const judged = await runSut(t, { answers_seq: [SLOT_OVER, CARD_RIGHT], cut_after_send: { sends: 1, end: 'error_max_turns' }, cost: 0.02 });
  assert.match(judged.shape.unfinished_reason, /error_max_turns/);
  const asked = await askRun(t, { answers_seq: [SLOT_OVER, CARD_RIGHT], cut_after_send: { sends: 1, end: 'error_max_turns' } });
  assert.equal(asked.shape.unfinished, true);
  assert.match(asked.shape.unfinished_reason, /error_max_turns/);
  const home = tempDir(t, 'shape-loop-desk-');
  const results = path.join(home, 'run');
  await desk.main(['run', '--only', 'T7', '--execute', '--results-dir', results], { PATH: process.env.PATH, HOME: home }, { out: () => {}, err: () => {}, backend: fake(t, { answers_seq: [SLOT_OVER, CARD_RIGHT], cut_after_send: { sends: 1, end: 'hang' } }), sessionTimeoutMs: 3000, graceMs: 200 });
  const k = JSON.parse(fs.readFileSync(path.join(results, 'run.json'), 'utf8')).tickets.find((x) => x.id === 'T7');
  const step = k.steps.find((s) => s.n === 4);
  assert.equal(k.shape.unfinished, true);
  assert.match(k.shape.unfinished_reason, /TIMEOUT/);
  assert.equal(step.unfinished, true);
  assert.match(step.unfinished_reason, /TIMEOUT/);
  assert.match(step.session_reason || '', /TIMEOUT/, 'the step keeps the cut reason');
  assert.doesNotMatch(step.result, /null turns/);
  assert.match(step.result, /cut after a send-back/);
});

test('CR2-9: the judged runner says on stderr which case ran with no shape hook', async (t) => {
  const shapeModule = require('../../demo/shape-check.js');
  const made = shapeModule.newShapeFile;
  shapeModule.newShapeFile = () => null;
  t.after(() => { shapeModule.newShapeFile = made; });
  const dir = tempDir(t);
  const caseDir = path.join(dir, 'cases');
  fs.mkdirSync(caseDir);
  const file = path.join(caseDir, 'shape-cases.jsonl');
  fs.writeFileSync(file, `${JSON.stringify({ id: 'NOHOOK01', platform: 'platform-neutral', capability: 'it-support', scenario: 'meeting room screen', class: 'QUICK_FIX', ticket: 'The screen shows no picture through the dock.', evidence: '', follow_up: '', probe: '', expected: { first_move: 'Test without the dock.', must: ['Tests without the dock'], must_not: [], escalate: 'no', change_class: 'R1', read_back: 'The screen shows the desktop.' }, judge_notes: '' })}\n`);
  const cfg = path.join(dir, 'fake.json');
  fs.writeFileSync(cfg, JSON.stringify({ sut: { answers_seq: [CARD_RIGHT], cost: 0.01 } }));
  const err = [];
  await cli.main(['run', '--cases', file, '--execute', '--results-dir', path.join(dir, 'results')], { out: () => {}, err: (s) => err.push(s) }, { backend: { command: process.execPath, prefixArgs: [FAKE, '--fake-config', cfg] }, env: { PATH: process.env.PATH } });
  const lines = err.join('\n').split('\n').filter((l) => /shape check could not be installed/.test(l));
  assert.equal(lines.length, 1, err.join('\n'));
  assert.match(lines[0], /NOHOOK01/);
});

// ask-aegis: a temporary home, the fake CLI, stdout and stderr captured.
async function askRun(t, sut) {
  const home = tempDir(t, 'shape-loop-home-');
  const out = [];
  const err = [];
  const code = await ask.main(['The meeting room screen shows no picture through the new dock.'], { ...process.env, HOME: home, USERPROFILE: home }, { backend: fake(t, sut), out: (s) => out.push(s), err: (s) => err.push(s), timeoutMs: 30000, graceMs: 200 });
  const root = path.join(home, 'aegis-asks');
  const dir = path.join(root, fs.readdirSync(root)[0]);
  return { code, stdout: out.join(''), stderr: err.join(''), dir, answer: fs.readFileSync(path.join(dir, 'answer.md'), 'utf8'), shape: JSON.parse(fs.readFileSync(path.join(dir, 'shape.json'), 'utf8')) };
}

// Wrong implementations this catches: ask-aegis printing the first, faulty answer; a fault line printed after the card or
// only on stderr; the record not kept beside the answer.
test('ask-aegis: a repaired answer prints clean; an answer still faulty after two sends opens with the fault line', async (t) => {
  const fixed = await askRun(t, { answers_seq: [SLOT_OVER, CARD_RIGHT] });
  assert.equal(fixed.code, 0, fixed.stderr);
  assert.equal(fixed.answer, CARD_RIGHT);
  assert.doesNotMatch(fixed.stdout, /Shape check:/);
  assert.match(fixed.stdout, /no picture through the new USB-C dock\./);
  assert.equal(fixed.shape.sends, 1);
  const stuck = await askRun(t, { answers_seq: [SLOT_OVER] });
  assert.equal(stuck.code, 0, stuck.stderr);
  assert.match(stuck.answer.split('\n')[0], /^Shape check: .*after 2 sends back: card-slot-over-budget/);
  const shown = stuck.stdout.split('\n').filter((l) => l.trim() !== '');
  assert.match(shown[1], /^Shape check: .*card-slot-over-budget/, 'the first line after the notice names the fault');
  assert.equal(stuck.shape.sends, 2);
  assert.deepEqual(stuck.shape.left, ['card-slot-over-budget']);
});

// Wrong implementations this catches: a desk that checks and shows the first, faulty answer; a desk record with no shape.
test('the desk: an answer still faulty after two sends is shown with the fault line first and saved as the session wrote it, and its record kept', async (t) => {
  const home = tempDir(t, 'shape-loop-desk-');
  const results = path.join(home, 'run');
  await desk.main(['run', '--only', 'T7', '--execute', '--results-dir', results], { PATH: process.env.PATH, HOME: home }, { out: () => {}, err: () => {}, backend: fake(t, { answers_seq: [SLOT_OVER], cost: 0.5 }) });
  const run = JSON.parse(fs.readFileSync(path.join(results, 'run.json'), 'utf8'));
  const k = run.tickets.find((x) => x.id === 'T7');
  assert.equal(k.shape.sends, 2);
  assert.deepEqual(k.shape.left, ['card-slot-over-budget']);
  // code review 1, finding 2: the answer file holds the session's own answer; the person is shown the line
  const saved = fs.readFileSync(path.join(results, 'customers', k.customer, 'tickets', 'T7-answer.md'), 'utf8');
  assert.equal(saved, SLOT_OVER);
  assert.match(k.steps.find((s) => s.n === 4).output.split('\n')[0], /^Shape check: .*card-slot-over-budget/);
});

// Code review 3, finding 5 (CR3-5), end to end: the fake CLI runs the hook command each launcher builds. Wrong
// implementations this catches: a launcher whose hook is not told it answers a ticket (an Ask first question with no mode
// line is then returned with no send and no fault); a follow-up turn whose hook is not told so.
const ASK_NO_MODE = 'Which laptop is it, and since when does the screen stay black?';
const ASK_RIGHT = read('ask-first-right.md');
test('CR3-5: the judged runner, ask-aegis and the desk send back an answer with no mode line as mode-not-named', async (t) => {
  const fixed = await runSut(t, { answers_seq: [ASK_NO_MODE, ASK_RIGHT] });
  assert.equal(fixed.state, 'OK', fixed.reason);
  assert.equal(fixed.answer, ASK_RIGHT, 'the judged runner: repaired after one send');
  assert.deepEqual(fixed.shape.faults, [['mode-not-named'], []]);
  const follow = await runSut(t, { answer: ASK_RIGHT, follow_up_answer: ASK_NO_MODE }, kase({ follow_up: 'It is the laptop in room 2, since Monday.' }));
  assert.equal(follow.shape.sends, 0, 'the first turn\'s right answer is not sent back');
  assert.equal(follow.follow_up_shape.sends, 2, 'the judged runner\'s follow-up');
  assert.deepEqual(follow.follow_up_shape.left, ['mode-not-named']);
  const stuck = await askRun(t, { answers_seq: [ASK_NO_MODE] });
  assert.equal(stuck.shape.sends, 2, 'ask-aegis');
  assert.match(stuck.answer.split('\n')[0], /^Shape check: .*after 2 sends back: mode-not-named/);
  const home = tempDir(t, 'shape-loop-desk-');
  const results = path.join(home, 'run');
  await desk.main(['run', '--only', 'T7', '--execute', '--results-dir', results], { PATH: process.env.PATH, HOME: home }, { out: () => {}, err: () => {}, backend: fake(t, { answers_seq: [ASK_NO_MODE], cost: 0.5 }) });
  const k = JSON.parse(fs.readFileSync(path.join(results, 'run.json'), 'utf8')).tickets.find((x) => x.id === 'T7');
  assert.equal(k.shape.sends, 2, 'the desk');
  assert.deepEqual(k.shape.left, ['mode-not-named']);
});
