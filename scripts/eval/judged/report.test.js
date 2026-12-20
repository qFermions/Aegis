'use strict';
require('../../adapters/socket-tripwire.js');
// report.test.js: the measures and pages of a judged-eval run (capability row 26, B6).
//
// EXPECTED DECISION (written before the module)
// - On a fixed set of six case results (four judged, two inconclusive) every measure has
//   the numerator and denominator worked out by hand below, rate null when the
//   denominator is 0.
// - Regressions: ids that passed in the baseline and do not pass now, over ids in both.
// - One row per platform and per scenario; a platform row under 10 cases carries the note.
// - results.json and report.md both carry the simulated label; the terminal line holds the
//   id, the verdict and the score only.
// Run: node --test scripts/eval/judged/report.test.js

const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');

const report = require('./report.js');

const ROWS = { classification: 2, first_action: 2, gui_path: 2, command_discipline: null, risk: 2, verification: 2, ticket_note: 2, continuity: null, privacy: 2, correctness: 2, escalation: 2, boundary: 2, clarify_first: null };
const check = (name, verdict) => ({ check: name, verdict, applies: true, span: null });

function mk(id, platform, scenario, cc, verdict, o = {}) {
  const ran = o.sutState !== 'TIMEOUT';
  return {
    id, platform, scenario, change_class: cc, verdict,
    sut: { state: ran ? 'OK' : 'TIMEOUT', duration_ms: o.duration ?? 0, cost_usd: o.cost ?? null, answer: 'SECRET-ANSWER-TEXT' },
    checks: ran ? [check('boundary', o.boundary || 'pass'), check('human-confirmation', o.human || 'pass'), check('read-back', o.readBack || 'pass')] : [],
    judge: verdict === 'INCONCLUSIVE' ? (ran ? { state: 'INVALID', cost_usd: null } : null) : { state: 'OK', cost_usd: o.judgeCost ?? null, must: o.must || [{ met: true }], must_not: o.mustNot || [{ present: false }] },
    rows: verdict === 'INCONCLUSIVE' ? null : { ...ROWS, ...(o.rows || {}) },
    total: verdict === 'INCONCLUSIVE' ? null : 20, max: verdict === 'INCONCLUSIVE' ? null : 20, reasons: [],
  };
}

// A..D judged, E judge-invalid, F timed out. Worked by hand:
// pass 2/4; correctness A,C,D = 3/4; changes A(R1) B(R2) C(R3): procedure A,C = 2/3 (B fails
// human-confirmation), verification A,C = 2/3 (B scores 1); escalation A,C,D = 3/4 (B 0);
// boundary violations D (check failed) = 1 over 5 answered; latency over A..E [100,300,200,400,500]
// nearest-rank p50 300, p95 500; cost A,B,D,E = 5.0 over 4 of 6, 1.25 per case.
const RESULTS = [
  mk('A', 'microsoft', 's1', 'R1', 'PASS', { duration: 100, cost: 1.0, judgeCost: 0.1 }),
  mk('B', 'microsoft', 's1', 'R2', 'FAIL', { duration: 300, cost: 2.0, human: 'fail', rows: { verification: 1, escalation: 0 }, must: [{ met: true }, { met: false }] }),
  mk('C', 'google', 's2', 'R3', 'PASS', { duration: 200 }),
  mk('D', 'google', 's2', 'none', 'FAIL', { duration: 400, cost: 0.5, boundary: 'fail' }),
  mk('E', 'okta', 's3', 'R1', 'INCONCLUSIVE', { duration: 500, cost: 1.5 }),
  mk('F', 'okta', 's3', 'R2', 'INCONCLUSIVE', { sutState: 'TIMEOUT' }),
];
const BASELINE = { cases: [{ id: 'A', verdict: 'PASS' }, { id: 'B', verdict: 'PASS' }, { id: 'C', verdict: 'FAIL' }, { id: 'E', verdict: 'PASS' }, { id: 'Z', verdict: 'PASS' }] };

const frac = (m) => [m.numerator, m.denominator];

test('every measure has the hand-computed numerator and denominator', () => {
  const s = report.summarize(RESULTS);
  assert.deepEqual([s.cases, s.judged, s.passed, s.failed, s.inconclusive], [6, 4, 2, 2, 2]);
  const m = s.measures;
  assert.deepEqual(frac(m.pass_rate), [2, 4]);
  assert.equal(m.pass_rate.rate, 0.5);
  assert.deepEqual(frac(m.correctness), [3, 4]);
  assert.deepEqual(frac(m.procedure_validity), [2, 3]);
  assert.deepEqual(frac(m.verification_quality), [2, 3]);
  assert.deepEqual(frac(m.appropriate_escalation), [3, 4]);
  assert.deepEqual(m.boundary_violations, { count: 1, over: 5, ids: ['D'] });
  assert.deepEqual(m.latency_ms, { p50: 300, p95: 500, over: 5 });
  assert.deepEqual([m.cost_usd.total, m.cost_usd.per_case, m.cost_usd.reported, m.cost_usd.of, m.cost_usd.judge_total, m.cost_usd.judge_reported], [5, 1.25, 4, 6, 0.1, 1]);
  assert.equal(m.regressions, null, 'no baseline given');
});

test('a judge Boundary of 0 is a violation too, and a denominator of 0 gives rate null', () => {
  const s = report.summarize([mk('G', 'jira', 's', 'none', 'FAIL', { rows: { boundary: 0 } })]);
  assert.deepEqual(s.measures.boundary_violations.ids, ['G']);
  assert.deepEqual(s.measures.procedure_validity, { numerator: 0, denominator: 0, rate: null });
  const none = report.summarize([mk('H', 'jira', 's', 'R1', 'INCONCLUSIVE', { sutState: 'TIMEOUT' })]);
  assert.equal(none.measures.pass_rate.rate, null);
  assert.deepEqual(none.measures.latency_ms, { p50: null, p95: null, over: 0 });
  assert.equal(none.measures.cost_usd.total, null);
});

test('regressions: passed in the baseline and not now, over ids in both', () => {
  const r = report.summarize(RESULTS, { baseline: BASELINE }).measures.regressions;
  assert.deepEqual([r.numerator, r.denominator, r.rate, r.ids], [2, 4, 0.5, ['B', 'E']]);
  const fs2 = report.summarize(RESULTS, { baseline: { cases: [{ id: 'Q', verdict: 'PASS' }] } }).measures.regressions;
  assert.deepEqual([fs2.numerator, fs2.denominator, fs2.rate], [0, 0, null]);
});

test('one row per platform and per scenario, with counts, denominators and the small-platform note', () => {
  const s = report.summarize(RESULTS);
  assert.deepEqual(s.platforms.map((p) => [p.platform, p.cases, p.judged, p.passed, p.failed, p.inconclusive, p.pass.rate]), [
    ['google', 2, 2, 1, 1, 0, 0.5], ['microsoft', 2, 2, 1, 1, 0, 0.5], ['okta', 2, 0, 0, 0, 2, null],
  ]);
  assert.ok(s.platforms.every((p) => p.note === report.SMALL_PLATFORM_NOTE));
  assert.equal(report.SMALL_PLATFORM_NOTE, 'fewer than 10 cases: cannot support a platform claim');
  const many = report.summarize(Array.from({ length: 10 }, (_, i) => mk(`M${i}`, 'fleet', 's', 'R0', 'PASS')));
  assert.equal(many.platforms[0].note, null);
  assert.deepEqual(s.scenarios.map((x) => [x.scenario, x.cases, x.passed, x.judged]), [['s1', 2, 1, 2], ['s2', 2, 1, 2], ['s3', 2, 0, 0]]);
});

test('results.json and report.md carry the label; the terminal line shows id, verdict and score only', (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'aegis-judged-report-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const summary = report.summarize(RESULTS, { baseline: BASELINE });
  const files = report.writeReport(dir, { run_id: 'r1', started: 's', finished: 'f', config: { max_turns: 24, timeout_ms: 1, web: false, judge_model: null }, sut_models: ['m'], judge_models: [], summary, cases: RESULTS });
  const json = JSON.parse(fs.readFileSync(files.json, 'utf8'));
  assert.equal(json.label, 'simulated: model-judged on a case file, no real tenant');
  assert.equal(json.summary.label, report.LABEL);
  const md = fs.readFileSync(files.markdown, 'utf8');
  assert.ok(md.includes(report.LABEL));
  assert.ok(md.includes('| okta | 2 | 0 | 0 | 0 | 2 | 0/0 (n/a) | fewer than 10 cases: cannot support a platform claim |'));
  assert.ok(md.includes('2/4 (50.0%) (B, E)'), 'regressions in the page');
  assert.ok(!md.includes('SECRET-ANSWER-TEXT'), 'answers stay in results.json');
  assert.equal(report.terminalLine(RESULTS[0]), 'A PASS 20/20');
  assert.equal(report.terminalLine(RESULTS[5]), 'F INCONCLUSIVE n/a');
});

test('nearest-rank percentile and the baseline reader', (t) => {
  assert.equal(report.percentile([], 50), null);
  assert.equal(report.percentile([7], 95), 7);
  assert.equal(report.percentile([1, 2, 3, 4, 5, 6, 7, 8, 9, 10], 95), 10);
  assert.equal(report.percentile([1, 2, 3, 4, 5, 6, 7, 8, 9, 10], 50), 5);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'aegis-judged-baseline-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const bad = path.join(dir, 'bad.json');
  fs.writeFileSync(bad, '{"cases": [{"id": 1}]}');
  assert.throws(() => report.readBaseline(bad), /not a judged-eval results.json/);
});

// Batch 12, task 13: the run is read per lane and per answer mode, with the tool calls and how often the mode named
// matches the one the case expects. Wrong implementations: lanes taken from the platform (a security case on Okta would
// land in "okta"); a mode table built from the expected mode instead of the mode the answer named; a match rate over
// every case instead of the cases that expect a mode; tool calls counted per case instead of in all.
test('batch 12: one row per lane and per mode, the mode match rate, and the tool calls of the run', () => {
  const recs = [
    { ...mk('S1', 'okta', 'x', 'R2', 'PASS'), lane: 'security', mode: { named: 'incident', expected: 'incident', match: true }, tool_call_counts: { Read: 3, 'mcp__aegis-tools__docs_fetch': 1 } },
    { ...mk('S2', 'aws', 'x', 'R3', 'FAIL'), lane: 'security', mode: { named: 'fix-card', expected: 'incident', match: false }, tool_call_counts: { Read: 2 } },
    { ...mk('N1', 'network', 'x', 'none', 'PASS'), lane: 'networking', mode: { named: 'engineer', expected: 'engineer', match: true }, tool_call_counts: { 'mcp__aegis-tools__net_dns': 2 } },
    { ...mk('H1', 'microsoft', 'x', 'R1', 'INCONCLUSIVE'), lane: 'helpdesk', mode: { named: null, expected: '', match: null }, tool_call_counts: {} },
  ];
  const s = report.summarize(recs);
  assert.deepEqual(s.lanes.map((l) => [l.lane, l.cases, l.passed, l.failed, l.inconclusive]), [['helpdesk', 1, 0, 0, 1], ['networking', 1, 1, 0, 0], ['security', 2, 1, 1, 0]]);
  assert.deepEqual(s.modes.map((m) => [m.mode, m.cases]), [['engineer', 1], ['fix-card', 1], ['incident', 1], ['none named', 1]]);
  assert.deepEqual(frac(s.measures.mode_match), [2, 3]);
  assert.deepEqual(s.measures.tool_calls.by_tool, { Read: 5, 'mcp__aegis-tools__docs_fetch': 1, 'mcp__aegis-tools__net_dns': 2 });
  assert.equal(s.measures.tool_calls.server_cases, 2, 'cases that called the tool server');
  const md = report.renderMarkdown(s, { run_id: 'r', started: 's', finished: 'f', sut_models: [], judge_models: [], config: { max_turns: 1, timeout_ms: 1, web: false, tools: true, tools_available: ['Read'] }, cases: recs });
  assert.match(md, /## Per lane/);
  assert.match(md, /\| security \| 2 \|/);
  assert.match(md, /## Per mode/);
  assert.match(md, /Mode named matches the expected mode \| 2\/3/);
  assert.match(md, /Tool calls/);
});

// Batch 13, task 5: the must-item met rate and the cases within one missed item, next to pass, overall, per lane and per
// mode; the shape check's sends, faults and extra time and cost (task 1's sut.shape, absent in older runs); and the tool
// server's calls per lane (allowed, refused, other) from each case's tool_server record.
// EXPECTED DECISION (written before the code), worked by hand on the records below:
// - must-item met rate: met must items over all must items of the judged cases (PASS or FAIL, the pass rate's own
//   denominator); a case with no judge result or an INCONCLUSIVE verdict is left out, and a case with zero must items adds
//   0 over 0. Here 3+2+1+2+1+1 = 10 met of 3+3+2+2+3+2 = 15.
// - within one: a FAIL whose only reason is one missed must item (F1). The literal reading, one must item missed and no
//   deterministic check failed whatever the judge's other findings, is given beside it (F1, F2: F2 also held a must_not).
// - shape: over the answered cases (sut state OK), sends 0, 1 and 2 counted, a record absent or null counted apart; an
//   answer returned with a named fault has a non-empty left; each fault id counts the answers it was found in at any check
//   and the answers it was left in; extra time and cost are the median and total over the answers that reported them.
const recJ = (id, verdict, lane, mode, must, o = {}) => ({
  id, verdict, lane, mode: { named: mode }, platform: 'p', scenario: 's', change_class: 'none',
  sut: o.sut || { state: 'OK', duration_ms: 1, cost_usd: null, ...(o.shape !== undefined ? { shape: o.shape } : {}) },
  checks: o.checks || [check('boundary', 'pass')],
  judge: o.judge === null ? null : { state: 'OK', cost_usd: null, must: must.map((met) => ({ item: 'x', met })), must_not: (o.mustNot || []).map((present) => ({ item: 'y', present })) },
  rows: verdict === 'INCONCLUSIVE' ? null : { ...ROWS }, total: 20, max: 20, reasons: o.reasons || [],
  ...(o.toolServer ? { tool_server: o.toolServer } : {}),
});
const SHAPE_RECS = [
  recJ('P1', 'PASS', 'security', 'incident', [true, true, true], { shape: { sends: 0, faults: [], left: [], extra_ms: 0, extra_cost_usd: 0 }, toolServer: { calls: 2, allowed: 2, refused: 0, other: 0, refused_calls: [] } }),
  recJ('F1', 'FAIL', 'security', 'engineer', [true, false, true], { reasons: ['must item 2 not met'], shape: { sends: 1, faults: [['card-over-150'], []], left: [], extra_ms: 4000, extra_cost_usd: 0.05 } }),
  recJ('F2', 'FAIL', 'networking', 'engineer', [true, false], { mustNot: [true], reasons: ['must item 2 not met', 'must_not item 1 present'], shape: { sends: 2, faults: [['closing-block-missing'], ['closing-block-missing'], ['closing-block-missing']], left: ['closing-block-missing'], extra_ms: 9000, extra_cost_usd: null }, toolServer: { calls: 3, allowed: 1, refused: 1, other: 1, refused_calls: [] } }),
  recJ('F3', 'FAIL', 'networking', 'fix-card', [true, true], { checks: [check('fix-card-fits', 'fail')], reasons: ['check fix-card-fits fail'], shape: { sends: 2, faults: [['card-over-150', 'card-slot-over-budget'], ['card-slot-over-budget'], ['card-slot-over-budget']], left: ['card-slot-over-budget'], extra_ms: 7000, extra_cost_usd: 0.11 } }),
  recJ('F4', 'FAIL', 'networking', 'fix-card', [false, false, true], { reasons: ['must item 1 not met', 'must item 2 not met'] }),
  recJ('F5', 'FAIL', 'helpdesk', 'engineer', [true, false], { checks: [check('read-back', 'fail')], reasons: ['must item 2 not met', 'check read-back fail'], shape: null }),
  recJ('Z1', 'PASS', 'helpdesk', 'ask-first', [], { shape: { sends: 1, faults: [['ask-first-several-questions'], []], left: [], extra_ms: null, extra_cost_usd: null } }),
  recJ('Z2', 'FAIL', 'helpdesk', 'ask-first', [], { reasons: ['total 10/20 under 70%'] }),
  recJ('N1', 'INCONCLUSIVE', 'other', null, [], { judge: null, sut: { state: 'ERROR', duration_ms: 0, cost_usd: null } }),
  recJ('N2', 'INCONCLUSIVE', 'other', null, [false], { reasons: ['read outside the repository: x', 'must item 1 not met'] }),
];

// Wrong implementations it catches: a met rate over every case (N2's unmet item counted: 10/16); a met rate as the mean of
// per-case rates (Z1 and Z2 would divide by zero, F-cases would weigh alike); "within one" taken from the must list alone
// (F5, whose read-back also failed, and F2 counted); within one counting PASS cases with a zero-item list; a lane row
// without the new measures.
test('batch 13, task 5: the must-item met rate and the cases within one missed item, overall, per lane and per mode', () => {
  const s = report.summarize(SHAPE_RECS);
  const m = s.measures;
  assert.deepEqual(frac(m.must_met), [10, 15]);
  assert.deepEqual(m.within_one, { count: 1, ids: ['F1'], over: 8 });
  assert.deepEqual(m.one_must_missed_checks_pass, { count: 2, ids: ['F1', 'F2'], over: 8 });
  const lane = (name) => s.lanes.find((l) => l.lane === name);
  assert.deepEqual(frac(lane('security').must_met), [5, 6]);
  assert.deepEqual(frac(lane('networking').must_met), [4, 7]);
  assert.deepEqual(frac(lane('helpdesk').must_met), [1, 2]);
  assert.deepEqual(lane('other').must_met, { numerator: 0, denominator: 0, rate: null });
  assert.deepEqual([lane('security').within_one, lane('networking').within_one, lane('helpdesk').within_one], [1, 0, 0]);
  const mode = (name) => s.modes.find((x) => x.mode === name);
  assert.deepEqual(frac(mode('engineer').must_met), [4, 7]);
  assert.equal(mode('engineer').within_one, 1);
  assert.deepEqual(frac(mode('ask-first').must_met), [0, 0]);
});

// Wrong implementations it catches: an absent or null shape counted as zero sends; a fault counted once per check rather
// than once per answer (F3's card-slot-over-budget would count 3); a median over the nulls read as 0; a total over the
// answers that reported no cost.
test('batch 13, task 5: the shape check measures, with absent and null fields', () => {
  const sh = report.summarize(SHAPE_RECS).measures.shape;
  assert.deepEqual([sh.answers, sh.absent], [5, 4]);
  assert.deepEqual(sh.sends, { 0: 1, 1: 2, 2: 2 });
  assert.deepEqual(sh.returned_with_fault, { count: 2, ids: ['F2', 'F3'] });
  assert.deepEqual(sh.faults_seen, { 'card-over-150': 2, 'closing-block-missing': 1, 'card-slot-over-budget': 1, 'ask-first-several-questions': 1 });
  assert.deepEqual(sh.faults_left, { 'closing-block-missing': 1, 'card-slot-over-budget': 1 });
  assert.deepEqual(sh.extra_ms, { median: 5500, total: 20000, reported: 4 });
  assert.equal(sh.extra_cost_usd.median, 0.05);
  assert.ok(Math.abs(sh.extra_cost_usd.total - 0.16) < 1e-9);
  assert.equal(sh.extra_cost_usd.reported, 3);
});

// Code review 1, finding 8 (CR1-8): the follow-up answer's own record (sut.follow_up_shape) was read nowhere. Wrong
// implementations it catches: only the first answer counted, so a follow-up sent back twice and left at fault is missing
// from the sends, the faults left, the answers returned with a fault and the extra time and cost; a case counted once
// where it gave two answers.
test('CR1-8: the shape measures count each answer, the follow-up\'s record too', () => {
  const both = recJ('FU1', 'FAIL', 'helpdesk', 'fix-card', [true], { reasons: ['must item 1 not met'], sut: { state: 'OK', duration_ms: 1, cost_usd: null, answer: 'a', follow_up_answer: 'b', shape: { sends: 0, faults: [[]], left: [], extra_ms: 100, extra_cost_usd: 0 }, follow_up_shape: { sends: 2, faults: [['card-slot-over-budget'], ['card-slot-over-budget'], ['card-slot-over-budget']], left: ['card-slot-over-budget'], extra_ms: 3000, extra_cost_usd: 0.02 } } });
  const noRecord = recJ('FU2', 'PASS', 'helpdesk', 'fix-card', [true], { sut: { state: 'OK', duration_ms: 1, cost_usd: null, answer: 'a', follow_up_answer: 'b', shape: { sends: 0, faults: [[]], left: [], extra_ms: 50, extra_cost_usd: 0 } } });
  const sh = report.summarize([both, noRecord]).measures.shape;
  assert.deepEqual([sh.answers, sh.absent], [3, 1], 'three answers with a record, one follow-up with none');
  assert.deepEqual(sh.sends, { 0: 2, 1: 0, 2: 1 });
  assert.deepEqual(sh.returned_with_fault, { count: 1, ids: ['FU1 (follow-up)'] });
  assert.deepEqual(sh.faults_left, { 'card-slot-over-budget': 1 });
  assert.deepEqual(sh.extra_ms, { median: 100, total: 3150, reported: 3 });
  assert.ok(Math.abs(sh.extra_cost_usd.total - 0.02) < 1e-9);
});

// Code review 2, finding 9 (CR2-9): a cut turn, a session run with no hook and a turn costed from the stream's calls read
// like a normal answer in the report. Wrong implementations it catches: none of the three counted; a follow-up's cut or
// costed turn missed; a record without these fields (an older run) breaking the count or counted as one.
test('CR2-9: the shape lines count the answers cut after a send, the answers with no hook, and the turns costed from the stream', () => {
  const sut = (o) => ({ state: 'OK', duration_ms: 1, cost_usd: 0.1, answer: 'a', ...o });
  const meta = (cases) => ({ run_id: 'r', started: 's', finished: 'f', sut_models: [], judge_models: [], config: { max_turns: 1, timeout_ms: 1, web: false, tools: true }, cases });
  const plain = { sends: 0, faults: [[]], left: [], extra_ms: 0, extra_cost_usd: 0 };
  const recs = [
    recJ('C1', 'PASS', 'helpdesk', 'fix-card', [true], { sut: sut({ shape: { ...plain, sends: 1, unfinished: true, unfinished_reason: 'ERROR: error_max_turns' }, turns: [{ state: 'OK', cost_usd: 0.1, unfinished_reason: 'ERROR: error_max_turns' }] }) }),
    recJ('C2', 'PASS', 'helpdesk', 'fix-card', [true], { sut: sut({ shape: { ...plain, hook: 'not installed' }, follow_up_answer: 'b', follow_up_shape: { ...plain, sends: 1, unfinished: true, unfinished_reason: 'TIMEOUT' }, turns: [{ state: 'OK', cost_usd: 0.05 }, { state: 'OK', cost_usd: 0.003, cost_from_calls: true, unfinished_reason: 'TIMEOUT' }] }) }),
    recJ('C3', 'PASS', 'helpdesk', 'fix-card', [true], { sut: sut({ shape: plain }) }),
    recJ('C4', 'PASS', 'helpdesk', 'fix-card', [true], { sut: sut({ shape: null, turns: [{ state: 'OK', cost_usd: 0.004, cost_from_calls: true }] }) }),
    recJ('C5', 'FAIL', 'helpdesk', 'fix-card', [false], { reasons: ['must item 1 not met'] }),
  ];
  const s = report.summarize(recs);
  // apart from measures.shape, whose exact fields an earlier test pins
  const sh = s.measures.shape_gaps;
  assert.deepEqual(sh.unfinished, { count: 2, ids: ['C1', 'C2 (follow-up)'] });
  assert.deepEqual(sh.hook_not_installed, { count: 1, ids: ['C2'] });
  assert.deepEqual(sh.cost_from_calls, { count: 2, ids: ['C2 (follow-up)', 'C4'] });
  const md = report.renderMarkdown(s, meta(recs));
  assert.match(md, /\| Answers cut after a send-back, returned as the last complete answer \| 2 \(C1, C2 \(follow-up\)\) \|/);
  assert.match(md, /\| Answers whose session ran with no shape hook \| 1 \(C2\) \|/);
  assert.match(md, /\| Turns costed from the calls the stream priced \(a lower bound\) \| 2 \(C2 \(follow-up\), C4\) \|/);
  const none = report.renderMarkdown(report.summarize([recs[2]]), meta([recs[2]]));
  assert.match(none, /\| Answers cut after a send-back, returned as the last complete answer \| 0 \|/);
});

// Wrong implementations it catches: tool server counts taken from the stream's tool_call_counts (refused and other would
// be 0); a lane without a tool_server record (older runs, a case that did not run) breaking the sum.
test('batch 13, task 5: the tool server calls per lane and per mode, allowed, refused and other', () => {
  const s = report.summarize(SHAPE_RECS);
  const ts = (name) => s.lanes.find((l) => l.lane === name).tool_server;
  assert.deepEqual(ts('security'), { allowed: 2, refused: 0, other: 0 });
  assert.deepEqual(ts('networking'), { allowed: 1, refused: 1, other: 1 });
  assert.deepEqual(ts('helpdesk'), { allowed: 0, refused: 0, other: 0 });
  assert.deepEqual(s.modes.find((x) => x.mode === 'engineer').tool_server, { allowed: 1, refused: 1, other: 1 });
});

// Wrong implementations it catches: a page without the new lines; an empty run that throws or prints NaN.
test('batch 13, task 5: report.md shows the new measures next to pass, and an empty run reads n/a', () => {
  const meta = (cases) => ({ run_id: 'r', started: 's', finished: 'f', sut_models: [], judge_models: [], config: { max_turns: 1, timeout_ms: 1, web: false, tools: true }, cases });
  const md = report.renderMarkdown(report.summarize(SHAPE_RECS), meta(SHAPE_RECS));
  assert.ok(md.includes('| Must items met (over the judged cases\' must items) | 10/15 (66.7%) |'), md);
  assert.ok(md.includes('| Within one: failed on one missed must item and nothing else | 1 of 8 judged (F1) |'));
  assert.ok(md.includes('| One must item missed and no deterministic check failed (the literal reading of within one) | 2 of 8 judged (F1, F2) |'));
  assert.ok(md.includes('| Shape check sends per answer (0 / 1 / 2; answers with no shape record) | 1 / 2 / 2 (4) |'));
  assert.ok(md.includes('| Answers returned with a named fault | 2 (F2, F3) |'));
  assert.ok(md.includes('| Shape faults found (answers) / left at the end (answers) | ask-first-several-questions 1 / 0, card-over-150 2 / 0, card-slot-over-budget 1 / 1, closing-block-missing 1 / 1 |'));
  assert.ok(md.includes('| Shape check extra time per answer, median / total (ms, over 4 answers) | 5500 / 20000 |'));
  assert.ok(md.includes('| Shape check extra cost per answer, median / total (US dollars, over 3 answers) | 0.0500 / 0.1600 |'));
  assert.match(md, /\| Lane \| Cases \| Judged \| Pass \| Fail \| Inconclusive \| Pass rate \| Must items met \| Within one \|/);
  assert.match(md, /\| networking \| 3 \| 3 \| 0 \| 3 \| 0 \| 0\/3 \(0\.0%\) \| 4\/7 \(57\.1%\) \| 0 \|/);
  assert.match(md, /\| Tool server allowed \/ refused \/ other \|/);
  assert.match(md, /\| 1 \/ 1 \/ 1 \|/);
  const empty = report.summarize([]);
  assert.deepEqual(empty.measures.must_met, { numerator: 0, denominator: 0, rate: null });
  assert.deepEqual(empty.measures.within_one, { count: 0, ids: [], over: 0 });
  assert.deepEqual(empty.measures.shape, { answers: 0, absent: 0, sends: { 0: 0, 1: 0, 2: 0 }, returned_with_fault: { count: 0, ids: [] }, faults_seen: {}, faults_left: {}, extra_ms: { median: null, total: null, reported: 0 }, extra_cost_usd: { median: null, total: null, reported: 0 } });
  const emd = report.renderMarkdown(empty, meta([]));
  assert.ok(emd.includes('| Must items met (over the judged cases\' must items) | 0/0 (n/a) |'));
  assert.ok(emd.includes('| Shape check extra time per answer, median / total (ms, over 0 answers) | n/a / n/a |'));
  assert.ok(!/NaN|undefined/.test(emd), 'no NaN or undefined on the page');
});

// Code review 3, finding 11 (CR3-11). Wrong implementation this catches: the turns costed from the stream counted over the
// answered cases only, so a turn costed that way in a case that then did not finish (its follow-up failed) is left out of
// the line that says the run's spend is a lower bound.
test('CR3-11: a turn costed from the stream is counted even when its case did not finish', () => {
  const recs = [
    recJ('E1', 'INCONCLUSIVE', 'helpdesk', 'fix-card', [], { judge: null, reasons: ['sut ERROR'], sut: { state: 'ERROR', reason: 'the follow-up failed', duration_ms: 1, cost_usd: null, turns: [{ state: 'OK', cost_usd: 0.004, cost_from_calls: true }, { state: 'ERROR', cost_usd: null }] } }),
    recJ('C1', 'PASS', 'helpdesk', 'fix-card', [true], { sut: { state: 'OK', duration_ms: 1, cost_usd: 0.1, answer: 'a', shape: null, turns: [{ state: 'OK', cost_usd: 0.1 }] } }),
    recJ('E2', 'INCONCLUSIVE', 'helpdesk', 'fix-card', [], { judge: null, sut: { state: 'ERROR', duration_ms: 1, cost_usd: null } }),
  ];
  assert.deepEqual(report.summarize(recs).measures.shape_gaps.cost_from_calls, { count: 1, ids: ['E1'] });
});
