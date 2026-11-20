'use strict';
require('../adapters/socket-tripwire.js');
// shape-timing.test.js: batch 13, the breaker's finding F1. The closing heading (CLOSING_HEADING, checks.js) and the mode
// line (MODE_LINE, answer.js) chained optional groups of spaces and marks before their end anchor, so a long run of spaces
// could be split between the groups in very many ways: 700 spaces after the heading took 33 s, 4,000 after a mode line
// 55 s, and ask-aegis took 115 s on a 1,000-byte answer. Each pattern's tail is now written so each character has one way
// to match.
// EXPECTED DECISION (written before the code)
// - The rewritten patterns accept and refuse exactly the forms the old ones did: every short form over the marks they
//   read, compared with the old pattern kept here as the reference.
// - 100 KB runs of spaces, tabs and mixed marks after a heading, a mode line, a card label and a closing part are read
//   in under BOUND_MS by shapeFaults and by the judged runChecks, and the hook as a process answers in under PROCESS_MS.
// Run: node --test scripts/demo/shape-timing.test.js

const assert = require('node:assert/strict');
const childProcess = require('node:child_process');
const test = require('node:test');

const shape = require('./shape-check.js');
const { MODE_LINE } = require('./answer.js');
const checks = require('../eval/judged/checks.js');

// The patterns as they were before F1, the reference the new ones must equal.
const OLD_CLOSING_HEADING = /^[ \t]*#{1,6}[ \t]*\**[ \t]*Human-run and read-back[ \t]*\**[ \t]*:?[ \t]*\**[ \t]*$/i;
const OLD_MODE_LINE = /^[\s>]*(?:\*\*)?Mode(?:\*\*)?[ \t]*:[ \t]*(?:\*\*)?[ \t]*(Fix card|Engineer answer|Incident answer|Ask first)[ \t]*(?:\*\*)?[ \t]*\.?[ \t]*$/i;

// Every string over the alphabet up to max characters.
function* strings(alphabet, max) {
  yield '';
  let level = [''];
  for (let n = 1; n <= max; n += 1) {
    const next = [];
    for (const s of level) for (const c of alphabet) { next.push(s + c); yield s + c; }
    level = next;
  }
}
function sameAnswers(oldRe, newRe, make, alphabet, max) {
  let count = 0;
  for (const s of strings(alphabet, max)) {
    const line = make(s);
    // the old pattern is slow only on long runs; these are short
    assert.equal(newRe.test(line), oldRe.test(line), JSON.stringify(line));
    if (oldRe.exec(line) && newRe.exec(line)) assert.equal(newRe.exec(line)[1], oldRe.exec(line)[1], JSON.stringify(line));
    count += 1;
  }
  return count;
}

// Wrong implementations this catches: a tail rewritten as one character class (it would accept "::" or ":*:*" after the
// heading, which the old pattern refused); a rewrite that drops the bold or the colon forms the old pattern accepted.
test('the closing heading accepts and refuses exactly the forms it did before', (t) => {
  const n1 = sameAnswers(OLD_CLOSING_HEADING, checks.CLOSING_HEADING, (s) => `## Human-run and read-back${s}`, [' ', '\t', '*', ':', '.', 'x'], 6);
  const n2 = sameAnswers(OLD_CLOSING_HEADING, checks.CLOSING_HEADING, (s) => `##${s}Human-run and read-back`, [' ', '\t', '*', '#', ':'], 6);
  const n3 = sameAnswers(OLD_CLOSING_HEADING, checks.CLOSING_HEADING, (s) => `${s}Human-run and read-back:`, [' ', '\t', '#', '*', 'x'], 8);
  t.diagnostic(`${n1 + n2 + n3} forms compared`);
});

// Wrong implementations this catches: a rewrite that loses the captured mode name; one that drops the bold or trailing
// stop forms the desk's mode row accepts.
test('the mode line accepts and refuses exactly the forms it did before, with the same mode captured', (t) => {
  const n1 = sameAnswers(OLD_MODE_LINE, MODE_LINE, (s) => `Mode: Fix card${s}`, [' ', '\t', '*', '.', 'x'], 7);
  const n2 = sameAnswers(OLD_MODE_LINE, MODE_LINE, (s) => `Mode:${s}Engineer answer`, [' ', '\t', '*', 'x'], 7);
  const n3 = sameAnswers(OLD_MODE_LINE, MODE_LINE, (s) => `${s}Mode${s.slice(0, 2)}: Ask first`, [' ', '>', '*', '\t', 'x'], 6);
  t.diagnostic(`${n1 + n2 + n3} forms compared`);
});

// The bound: each input of about 100 KB is read in under BOUND_MS on the machine that runs the test; the hook as a
// process (Node's start included) answers in under PROCESS_MS, far inside its 30-second limit.
const BOUND_MS = 1000;
const PROCESS_MS = 5000;
const KB = 100 * 1024;
const fill = (unit) => unit.repeat(Math.ceil(KB / unit.length)).slice(0, KB);
const RUNS = { spaces: ' ', tabs: '\t', 'mixed marks': ' \t*:', stars: '*', 'stars and spaces': '* ' };
function hostile() {
  const out = {};
  for (const [name, unit] of Object.entries(RUNS)) {
    out[`closing heading + ${name}`] = `Mode: Engineer answer\n## Engineer answer\n## Human-run and read-back${fill(unit)}x\n`;
    out[`closing heading head + ${name}`] = `Mode: Incident answer\n## Incident answer\n##${fill(unit)}x\n`;
    out[`mode line + ${name}`] = `Mode: Fix card${fill(unit)}x\n## Fix\n**What's wrong:** x.\n`;
    out[`mode line head + ${name}`] = `Mode:${fill(unit)}x\n`;
    out[`card label + ${name}`] = `Mode: Fix card\n## Fix\n**Stop if${fill(unit)}x\n`;
    out[`closing part + ${name}`] = `Mode: Engineer answer\n## Engineer answer\n## Human-run and read-back\n- Runs it${fill(unit)}x\n`;
  }
  // the breaker's F3 reads every card: thousands of card headings must not make it quadratic
  out['many card headings'] = `Mode: Fix card\n${fill("## Fix\n**What's wrong:** x.\n")}`;
  return out;
}
// A slow pattern blocks its process, so each reading runs in a child of its own, killed at KILL_MS: a regression fails the
// test instead of hanging the suite. The child prints the reader's own time.
const KILL_MS = 10000;
const READ = String.raw`
const path = require('node:path');
const [dir, reader] = process.argv.slice(1);
let text = '';
process.stdin.on('data', (d) => { text += d; });
process.stdin.on('end', () => {
  const shape = require(path.join(dir, 'shape-check.js'));
  const checks = require(path.join(dir, '..', 'eval', 'judged', 'checks.js'));
  const t0 = process.hrtime.bigint();
  if (reader === 'shapeFaults') shape.shapeFaults(text);
  else checks.runChecks({ expected: { change_class: 'R2' }, probe: '', evidence: '' }, { answer: text, follow_up_answer: null });
  process.stdout.write(String(Number(process.hrtime.bigint() - t0) / 1e6));
});`;
function timedInChild(reader, answer) {
  const r = childProcess.spawnSync(process.execPath, ['-e', READ, __dirname, reader], { input: answer, encoding: 'utf8', timeout: KILL_MS });
  return r.signal ? Infinity : Number(r.stdout);
}

// Wrong implementations this catches: a fix to one pattern that leaves the other slow; a reader the shape check calls
// that is still quadratic on a long run.
test('100 KB runs of spaces, tabs and marks are read in bounded time by shapeFaults and by the judged runChecks', (t) => {
  for (const [name, answer] of Object.entries(hostile())) {
    const a = timedInChild('shapeFaults', answer);
    const b = timedInChild('runChecks', answer);
    t.diagnostic(`${name}: shapeFaults ${a.toFixed(1)} ms, runChecks ${b.toFixed(1)} ms`);
    assert.ok(a < BOUND_MS, `${name}: shapeFaults ${Number.isFinite(a) ? `${a.toFixed(0)} ms` : `killed at ${KILL_MS} ms`}`);
    assert.ok(b < BOUND_MS, `${name}: runChecks ${Number.isFinite(b) ? `${b.toFixed(0)} ms` : `killed at ${KILL_MS} ms`}`);
  }
});

// Wrong implementation this catches: a pattern fixed in the module the test loads but not in the one the hook loads (or a
// hook slowed by something else on its input path).
test('the hook as a process answers on each 100 KB hostile answer in bounded time', (t) => {
  for (const [name, answer] of Object.entries(hostile())) {
    const input = JSON.stringify({ hook_event_name: 'Stop', session_id: 's', prompt_id: 'p', stop_hook_active: false, last_assistant_message: answer });
    const t0 = Date.now();
    const r = childProcess.spawnSync(process.execPath, [shape.HOOK_PATH, '/nonexistent-folder-for-timing/state.json'], { input, encoding: 'utf8', timeout: KILL_MS });
    const ms = Date.now() - t0;
    t.diagnostic(`${name}: hook ${ms} ms, exit ${r.status}`);
    assert.equal(r.signal, null, `${name}: not killed`);
    assert.ok(ms < PROCESS_MS, `${name}: ${ms} ms`);
  }
});
