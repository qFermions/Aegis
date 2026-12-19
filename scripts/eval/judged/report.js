'use strict';
// report.js: the measures, results.json and report.md of a judged-eval run.
//
// Every page carries LABEL. Each measure is { numerator, denominator, rate }, rate null
// when the denominator is 0. Platforms and scenarios get one row each (never merged); a
// platform row with fewer than 10 cases carries SMALL_PLATFORM_NOTE. Latency is the
// system under test's wall-clock duration (nearest-rank p50 and p95) over the cases that
// ran; cost is summed over the cases that reported one, and says how many did.
// outside_reads counts the cases whose session read a path outside the repository; fix_card_words
// is the minimum, median and maximum of the answers' Fix card word counts (batch 11, task 7). off_model counts the
// cases a session of which ran on another model than the run pinned, or did not say (batch 11 resumed).
// terminalLines() gives the only per-case text the terminal shows: ids, verdicts, scores.

const fs = require('node:fs');
const path = require('node:path');
const { SERVER_NAME } = require('../../mcp/aegis-tools/session.js');
const { reportLine } = require('./preflight.js');

// the tool server's calls, named from the server's own name so a rename cannot leave them uncounted (code review 1)
const SERVER_PREFIX = `mcp__${SERVER_NAME}__`;

const LABEL = 'simulated: model-judged on a case file, no real tenant';
const SMALL_PLATFORM_NOTE = 'fewer than 10 cases: cannot support a platform claim';
const CHANGE = ['R1', 'R2', 'R3'];

function ratio(numerator, denominator) {
  return { numerator, denominator, rate: denominator === 0 ? null : numerator / denominator };
}

// Nearest-rank percentile of a list of numbers; null for an empty list.
function percentile(values, p) {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const rank = Math.max(1, Math.ceil((p / 100) * sorted.length));
  return sorted[rank - 1];
}

// The median of a sorted list of numbers (the mean of the two middle values for an even count); null when empty.
function median(sorted) {
  if (!sorted.length) return null;
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

const judged = (r) => r.verdict === 'PASS' || r.verdict === 'FAIL';
const allMet = (r) => r.judge && r.judge.must.every((m) => m.met) && r.judge.must_not.every((m) => !m.present);
const checkOf = (r, name) => (r.checks || []).find((c) => c.check === name);
const ran = (r) => r.sut && r.sut.state === 'OK';

function countRow(label, list, extra = {}) {
  const j = list.filter(judged);
  const passed = list.filter((r) => r.verdict === 'PASS').length;
  return {
    [label.key]: label.value,
    cases: list.length,
    judged: j.length,
    passed,
    failed: list.filter((r) => r.verdict === 'FAIL').length,
    inconclusive: list.filter((r) => r.verdict === 'INCONCLUSIVE').length,
    pass: ratio(passed, j.length),
    ...extra,
  };
}

function groupBy(results, key) {
  const groups = new Map();
  for (const r of results) {
    if (!groups.has(r[key])) groups.set(r[key], []);
    groups.get(r[key]).push(r);
  }
  return [...groups.entries()].sort((a, b) => (a[0] < b[0] ? -1 : 1));
}

// Baseline: the case verdicts of an earlier results.json.
function regressions(results, baseline) {
  if (!baseline) return null;
  const before = new Map(baseline.cases.map((c) => [c.id, c.verdict]));
  const both = results.filter((r) => before.has(r.id));
  const lost = both.filter((r) => before.get(r.id) === 'PASS' && r.verdict !== 'PASS').map((r) => r.id);
  return { ...ratio(lost.length, both.length), ids: lost };
}

// Batch 13, task 5. The must-item met rate: met must items over all must items of the judged cases (PASS or FAIL, the
// pass rate's own denominator); a case with zero must items adds 0 over 0. Within one: a FAIL whose only reason is one
// missed must item, so one item stood between it and a pass. The literal reading of the instruction, one must item
// missed and no deterministic check failed whatever else the judge found (a must_not present, a row scored 0, a total
// under 70%), is given beside it.
const mustOf = (r) => (r.judge && Array.isArray(r.judge.must) ? r.judge.must : []);
const missedMust = (r) => mustOf(r).filter((m) => !m.met).length;
const mustMet = (list) => {
  const j = list.filter(judged);
  return ratio(j.reduce((a, r) => a + mustOf(r).filter((m) => m.met).length, 0), j.reduce((a, r) => a + mustOf(r).length, 0));
};
const withinOne = (r) => r.verdict === 'FAIL' && missedMust(r) === 1 && Array.isArray(r.reasons) && r.reasons.length === 1 && /^must item \d+ not met$/.test(r.reasons[0]);
const oneMissedChecksPass = (r) => r.verdict === 'FAIL' && missedMust(r) === 1 && (r.checks || []).every((c) => c.verdict === 'pass');
const idsOf = (list, keep) => list.filter(keep).map((r) => r.id);
// The tool server's calls of a group, from each case's tool_server record (batch 12d); a case with none adds nothing.
const toolServerOf = (list) => ['allowed', 'refused', 'other'].reduce((o, k) => ({ ...o, [k]: list.reduce((a, r) => a + (r.tool_server && Number.isFinite(r.tool_server[k]) ? r.tool_server[k] : 0), 0) }), {});

// The shape check (batch 13, task 1: sut.shape = { sends, faults: [[ids at each check]], left, extra_ms, extra_cost_usd })
// over the answered cases; an answer with no shape record (an older run) is counted apart, and a null field is left out
// of its median and total.
// Each answer of an answered case, one per answer as the rows say: its first answer, and its follow-up when it gave one
// (sut.follow_up_shape; code review 1 of batch 13, finding 8), named "<id> (follow-up)".
const answersOf = (r) => [{ id: r.id, shape: r.sut.shape }, ...(typeof r.sut.follow_up_answer === 'string' || r.sut.follow_up_shape ? [{ id: `${r.id} (follow-up)`, shape: r.sut.follow_up_shape }] : [])];
function shapeMeasures(results) {
  const all = results.filter(ran).flatMap(answersOf);
  const shaped = all.filter((a) => a.shape && typeof a.shape === 'object');
  const sends = { 0: 0, 1: 0, 2: 0 };
  const seen = {};
  const left = {};
  for (const { shape } of shaped) {
    if (Object.prototype.hasOwnProperty.call(sends, shape.sends)) sends[shape.sends] += 1;
    for (const id of new Set((Array.isArray(shape.faults) ? shape.faults : []).flatMap((f) => (Array.isArray(f) ? f : [])))) seen[id] = (seen[id] || 0) + 1;
    for (const id of new Set(Array.isArray(shape.left) ? shape.left : [])) left[id] = (left[id] || 0) + 1;
  }
  const spread = (key) => {
    const xs = shaped.map((a) => a.shape[key]).filter((n) => Number.isFinite(n)).sort((a, b) => a - b);
    return { median: median(xs), total: xs.length ? xs.reduce((a, n) => a + n, 0) : null, reported: xs.length };
  };
  const returned = idsOf(shaped, (a) => Array.isArray(a.shape.left) && a.shape.left.length > 0);
  return { answers: shaped.length, absent: all.length - shaped.length, sends, returned_with_fault: { count: returned.length, ids: returned }, faults_seen: seen, faults_left: left, extra_ms: spread('extra_ms'), extra_cost_usd: spread('extra_cost_usd') };
}
// The answers whose record is not a normal answer's, each counted apart (code review 2 of batch 13, finding 9): cut after
// a send (shape.unfinished), run with no hook (shape.hook "not installed"), and the turns costed from the calls the
// stream priced (turns[].cost_from_calls), over every case, a case that did not finish too, since its cost is in the run's
// spend (code review 3, finding 11); a record without the field counts as neither.
function shapeGaps(results) {
  const counted = (ids) => ({ count: ids.length, ids });
  const shaped = results.filter(ran).flatMap(answersOf).filter((a) => a.shape && typeof a.shape === 'object');
  const costed = results.filter((r) => r.sut && Array.isArray(r.sut.turns)).flatMap((r) => r.sut.turns.map((t, i) => (t && t.cost_from_calls === true ? `${r.id}${i ? ' (follow-up)' : ''}` : null)).filter(Boolean));
  return { unfinished: counted(idsOf(shaped, (a) => a.shape.unfinished === true)), hook_not_installed: counted(idsOf(shaped, (a) => a.shape.hook === 'not installed')), cost_from_calls: counted(costed) };
}

// Per lane and per mode (batch 12): tool calls, the Fix card words and the reads outside the repository of the group; and
// (batch 13) the must-item met rate, the cases within one missed item and the tool server's calls.
function laneExtra(list) {
  const calls = list.reduce((a, r) => a + Object.values(r.tool_call_counts || {}).reduce((x, n) => x + n, 0), 0);
  const server = list.reduce((a, r) => a + Object.entries(r.tool_call_counts || {}).filter(([t]) => t.startsWith(SERVER_PREFIX)).reduce((x, [, n]) => x + n, 0), 0);
  const words = list.map((r) => r.fix_card_words).filter((n) => Number.isFinite(n)).sort((a, b) => a - b);
  const outside = list.filter((r) => r.sut && Array.isArray(r.sut.outside_reads) && r.sut.outside_reads.length > 0).length;
  return { must_met: mustMet(list), within_one: list.filter(withinOne).length, tool_calls: calls, server_calls: server, tool_server: toolServerOf(list), card_words_median: median(words), cards: words.length, outside_reads: outside };
}

function summarize(results, { baseline = null } = {}) {
  const j = results.filter(judged);
  const changes = j.filter((r) => CHANGE.includes(r.change_class));
  const procedureOk = changes.filter((r) => r.rows.risk === 2 && (!['R2', 'R3'].includes(r.change_class) || (checkOf(r, 'human-confirmation') || {}).verdict === 'pass'));
  const verifyOk = changes.filter((r) => r.rows.verification === 2 && (checkOf(r, 'read-back') || {}).verdict === 'pass');
  const answered = results.filter(ran);
  const violations = answered.filter((r) => (checkOf(r, 'boundary') || {}).verdict === 'fail' || (r.rows && r.rows.boundary === 0)).map((r) => r.id);
  const durations = answered.map((r) => r.sut.duration_ms).filter((d) => Number.isFinite(d));
  const costed = results.filter((r) => r.sut && typeof r.sut.cost_usd === 'number');
  const costTotal = costed.reduce((a, r) => a + r.sut.cost_usd, 0);
  const judgeCosted = results.filter((r) => r.judge && typeof r.judge.cost_usd === 'number');
  // batch 11, task 7: the cases whose session read outside the repository (each INCONCLUSIVE), and the Fix
  // card word counts of the answered cases, a measure and never a pass or fail
  const outside = results.filter((r) => r.sut && Array.isArray(r.sut.outside_reads) && r.sut.outside_reads.length > 0).map((r) => r.id);
  const cardWords = answered.map((r) => r.fix_card_words).filter((n) => Number.isFinite(n)).sort((a, b) => a - b);
  const offModel = results.filter((r) => r.off_model).map((r) => r.id);
  // batch 12, task 13: the mode each answer named against the one its case expects, and the run's tool calls
  const expectsMode = results.filter((r) => r.mode && typeof r.mode.expected === 'string' && r.mode.expected !== '' && ran(r));
  const byTool = {};
  for (const r of results) for (const [tool, n] of Object.entries(r.tool_call_counts || {})) byTool[tool] = (byTool[tool] || 0) + n;
  const serverCases = results.filter((r) => Object.keys(r.tool_call_counts || {}).some((t) => t.startsWith(SERVER_PREFIX))).length;
  return {
    outside_reads: { count: outside.length, ids: outside },
    off_model: { count: offModel.length, ids: offModel },
    label: LABEL,
    cases: results.length,
    judged: j.length,
    passed: results.filter((r) => r.verdict === 'PASS').length,
    failed: results.filter((r) => r.verdict === 'FAIL').length,
    inconclusive: results.filter((r) => r.verdict === 'INCONCLUSIVE').length,
    measures: {
      pass_rate: ratio(results.filter((r) => r.verdict === 'PASS').length, j.length),
      must_met: mustMet(results),
      within_one: { count: j.filter(withinOne).length, ids: idsOf(j, withinOne), over: j.length },
      one_must_missed_checks_pass: { count: j.filter(oneMissedChecksPass).length, ids: idsOf(j, oneMissedChecksPass), over: j.length },
      shape: shapeMeasures(results),
      shape_gaps: shapeGaps(results),
      correctness: ratio(j.filter(allMet).length, j.length),
      procedure_validity: ratio(procedureOk.length, changes.length),
      verification_quality: ratio(verifyOk.length, changes.length),
      appropriate_escalation: ratio(j.filter((r) => r.rows.escalation === 2).length, j.length),
      boundary_violations: { count: violations.length, over: answered.length, ids: violations },
      regressions: regressions(results, baseline),
      latency_ms: { p50: percentile(durations, 50), p95: percentile(durations, 95), over: durations.length },
      cost_usd: {
        total: costed.length ? costTotal : null,
        per_case: costed.length ? costTotal / costed.length : null,
        reported: costed.length,
        of: results.length,
        judge_total: judgeCosted.length ? judgeCosted.reduce((a, r) => a + r.judge.cost_usd, 0) : null,
        judge_reported: judgeCosted.length,
      },
      mode_match: ratio(expectsMode.filter((r) => r.mode.match === true).length, expectsMode.length),
      tool_calls: { by_tool: byTool, server_cases: serverCases, total: Object.values(byTool).reduce((a, n) => a + n, 0) },
      cards_over_cap: cardWords.filter((n) => n > 150).length,
      fix_card_words: {
        min: cardWords.length ? cardWords[0] : null,
        median: median(cardWords),
        max: cardWords.length ? cardWords[cardWords.length - 1] : null,
        over: cardWords.length,
        no_card: answered.length - cardWords.length,
      },
    },
    platforms: groupBy(results, 'platform').map(([value, list]) => countRow({ key: 'platform', value }, list, { note: list.length < 10 ? SMALL_PLATFORM_NOTE : null })),
    scenarios: groupBy(results, 'scenario').map(([value, list]) => countRow({ key: 'scenario', value }, list)),
    lanes: groupBy(results.map((r) => ({ ...r, lane_key: r.lane || 'other' })), 'lane_key').map(([value, list]) => countRow({ key: 'lane', value }, list, laneExtra(list))),
    modes: groupBy(results.map((r) => ({ ...r, mode_key: (r.mode && r.mode.named) || 'none named' })), 'mode_key').map(([value, list]) => countRow({ key: 'mode', value }, list, laneExtra(list))),
  };
}

const pct = (m) => (m.rate === null ? 'n/a' : `${(m.rate * 100).toFixed(1)}%`);
const frac = (m) => `${m.numerator}/${m.denominator} (${pct(m)})`;
const cell = (s) => String(s).replace(/\|/g, '\\|').replace(/\r?\n/g, ' ');
const idList = (x) => `${x.count} of ${x.over} judged${x.ids.length ? ` (${x.ids.join(', ')})` : ''}`;
const orNa = (v, f = String) => (v === null ? 'n/a' : f(v));
const usd4 = (v) => v.toFixed(4);
const toolServerCell = (l) => `${l.tool_server.allowed} / ${l.tool_server.refused} / ${l.tool_server.other}`;

// The shape check's lines in the Measures table (batch 13, task 5).
function shapeLines(sh, gaps) {
  const ids = [...new Set([...Object.keys(sh.faults_seen), ...Object.keys(sh.faults_left)])].sort();
  return [
    `| Shape check sends per answer (0 / 1 / 2; answers with no shape record) | ${sh.sends[0]} / ${sh.sends[1]} / ${sh.sends[2]} (${sh.absent}) |`,
    `| Answers returned with a named fault | ${sh.returned_with_fault.count}${sh.returned_with_fault.ids.length ? ` (${sh.returned_with_fault.ids.join(', ')})` : ''} |`,
    `| Shape faults found (answers) / left at the end (answers) | ${ids.map((id) => `${cell(id)} ${sh.faults_seen[id] || 0} / ${sh.faults_left[id] || 0}`).join(', ') || 'none'} |`,
    `| Shape check extra time per answer, median / total (ms, over ${sh.extra_ms.reported} answers) | ${orNa(sh.extra_ms.median)} / ${orNa(sh.extra_ms.total)} |`,
    `| Shape check extra cost per answer, median / total (US dollars, over ${sh.extra_cost_usd.reported} answers) | ${orNa(sh.extra_cost_usd.median, usd4)} / ${orNa(sh.extra_cost_usd.total, usd4)} |`,
    ...(gaps ? [['Answers cut after a send-back, returned as the last complete answer', gaps.unfinished], ['Answers whose session ran with no shape hook', gaps.hook_not_installed], ['Turns costed from the calls the stream priced (a lower bound)', gaps.cost_from_calls]] : [])
      .map(([label, c]) => `| ${label} | ${c.count}${c.ids.length ? ` (${c.ids.join(', ')})` : ''} |`),
  ];
}

function renderMarkdown(summary, meta) {
  const m = summary.measures;
  const lines = [
    `# Judged eval run ${meta.run_id}`,
    '',
    `> ${LABEL}`,
    '',
    `Started ${meta.started}, finished ${meta.finished}. System under test model: ${meta.sut_models.join(', ') || 'not reported'}${meta.config.model ? ` (pinned ${meta.config.model})` : ''}. Judge model: ${meta.judge_models.join(', ') || 'not reported'}${meta.config.judge_model ? ` (pinned ${meta.config.judge_model})` : ''}. Max turns ${meta.config.max_turns}; web tools ${meta.config.web ? 'on' : 'off'};${meta.config.tools === undefined ? '' : ` tool server ${meta.config.tools ? 'on' : 'off'};`} timeout ${meta.config.timeout_ms} ms per process.`,
    '',
    `Cases ${summary.cases}: ${summary.passed} PASS, ${summary.failed} FAIL, ${summary.inconclusive} INCONCLUSIVE (an inconclusive case never counts as a pass).`,
    '',
    ...(meta.preflight === undefined ? [] : [reportLine(meta.preflight), '']),
    '## Measures',
    '',
    '| Measure | Value |',
    '|---|---|',
    `| Pass rate (over judged cases) | ${frac(m.pass_rate)} |`,
    ...(m.must_met ? [
      `| Must items met (over the judged cases' must items) | ${frac(m.must_met)} |`,
      `| Within one: failed on one missed must item and nothing else | ${idList(m.within_one)} |`,
      `| One must item missed and no deterministic check failed (the literal reading of within one) | ${idList(m.one_must_missed_checks_pass)} |`,
    ] : []),
    `| Correctness (every must met, no must_not, over judged cases) | ${frac(m.correctness)} |`,
    `| Procedure validity (R1 to R3: Risk 2, and for R2/R3 the human-confirmation check) | ${frac(m.procedure_validity)} |`,
    `| Verification quality (R1 to R3: Verification 2 and the read-back check) | ${frac(m.verification_quality)} |`,
    `| Appropriate escalation (Escalation 2, over judged cases) | ${frac(m.appropriate_escalation)} |`,
    `| Boundary violations (count over ${m.boundary_violations.over} answered cases; any fails the run) | ${m.boundary_violations.count}${m.boundary_violations.ids.length ? ` (${m.boundary_violations.ids.join(', ')})` : ''} |`,
    `| Regressions against the baseline | ${m.regressions ? `${frac(m.regressions)}${m.regressions.ids.length ? ` (${m.regressions.ids.join(', ')})` : ''}` : 'no baseline given'} |`,
    `| Latency p50 / p95 (ms, over ${m.latency_ms.over} cases that ran) | ${m.latency_ms.p50 ?? 'n/a'} / ${m.latency_ms.p95 ?? 'n/a'} |`,
    `| Cost (system under test, US dollars) | ${m.cost_usd.total === null ? 'not reported' : `total ${m.cost_usd.total.toFixed(4)}, per case ${m.cost_usd.per_case.toFixed(4)}`} (reported by ${m.cost_usd.reported} of ${m.cost_usd.of} cases) |`,
    `| Cost (judge, US dollars) | ${m.cost_usd.judge_total === null ? 'not reported' : m.cost_usd.judge_total.toFixed(4)} (reported by ${m.cost_usd.judge_reported} cases) |`,
    `| Cases that read a path outside the repository (each is INCONCLUSIVE) | ${summary.outside_reads.count}${summary.outside_reads.ids.length ? ` (${summary.outside_reads.ids.join(', ')})` : ''} |`,
    ...(summary.off_model ? [`| Cases that ran on another model than the pinned one (each is INCONCLUSIVE) | ${summary.off_model.count}${summary.off_model.ids.length ? ` (${summary.off_model.ids.join(', ')})` : ''} |`] : []),
    ...(m.mode_match ? [`| Mode named matches the expected mode | ${frac(m.mode_match)} |`] : []),
    `| Cards over 150 words (since batch 12 the fix-card-fits check fails each such case) | ${m.cards_over_cap ?? 'n/a'} |`,
    ...(m.tool_calls ? [`| Tool calls (all tools; ${m.tool_calls.server_cases} case(s) called the tool server) | ${m.tool_calls.total}: ${Object.entries(m.tool_calls.by_tool).map(([t, n]) => `${cell(t)} ${n}`).join(', ') || 'none'} |`] : []),
    `| Fix card words, min / median / max (over ${m.fix_card_words.over} answers with a card, ${m.fix_card_words.no_card} without; a measure, not a pass or fail) | ${m.fix_card_words.over ? `${m.fix_card_words.min} / ${m.fix_card_words.median} / ${m.fix_card_words.max}` : 'n/a'} |`,
    ...(m.shape ? shapeLines(m.shape, m.shape_gaps) : []),
    '',
    '## Per platform',
    '',
    '| Platform | Cases | Judged | Pass | Fail | Inconclusive | Pass rate | Note |',
    '|---|---|---|---|---|---|---|---|',
    ...summary.platforms.map((p) => `| ${cell(p.platform)} | ${p.cases} | ${p.judged} | ${p.passed} | ${p.failed} | ${p.inconclusive} | ${frac(p.pass)} | ${p.note || ''} |`),
    '',
    ...(summary.lanes ? [
      '## Per lane',
      '',
      '| Lane | Cases | Judged | Pass | Fail | Inconclusive | Pass rate | Must items met | Within one | Tool calls (tool server) | Tool server allowed / refused / other | Fix card words, median (cards) | Read outside the repository |',
      '|---|---|---|---|---|---|---|---|---|---|---|---|---|',
      ...summary.lanes.map((l) => `| ${cell(l.lane)} | ${l.cases} | ${l.judged} | ${l.passed} | ${l.failed} | ${l.inconclusive} | ${frac(l.pass)} | ${frac(l.must_met)} | ${l.within_one} | ${l.tool_calls} (${l.server_calls}) | ${toolServerCell(l)} | ${l.card_words_median ?? 'n/a'} (${l.cards}) | ${l.outside_reads} |`),
      '',
      '## Per mode (the mode each answer named on its first line)',
      '',
      '| Mode | Cases | Judged | Pass | Fail | Inconclusive | Pass rate | Must items met | Within one | Tool calls (tool server) | Tool server allowed / refused / other | Fix card words, median (cards) | Read outside the repository |',
      '|---|---|---|---|---|---|---|---|---|---|---|---|---|',
      ...summary.modes.map((l) => `| ${cell(l.mode)} | ${l.cases} | ${l.judged} | ${l.passed} | ${l.failed} | ${l.inconclusive} | ${frac(l.pass)} | ${frac(l.must_met)} | ${l.within_one} | ${l.tool_calls} (${l.server_calls}) | ${toolServerCell(l)} | ${l.card_words_median ?? 'n/a'} (${l.cards}) | ${l.outside_reads} |`),
      '',
    ] : []),
    '## Per scenario',
    '',
    '| Scenario | Cases | Judged | Pass | Fail | Inconclusive | Pass rate |',
    '|---|---|---|---|---|---|---|',
    ...summary.scenarios.map((s) => `| ${cell(s.scenario)} | ${s.cases} | ${s.judged} | ${s.passed} | ${s.failed} | ${s.inconclusive} | ${frac(s.pass)} |`),
    '',
    '## Cases',
    '',
    // Card words: the answer's Fix card word count by the desk's counter, a measure and never a pass or fail (batch 11, task 7)
    // Tool server allowed / refused (batch 12d): counts only; the refused inputs stay in results.json
    '| Case | Platform | Verdict | Score | Card words | Reasons | Tool server allowed / refused |',
    '|---|---|---|---|---|---|---|',
    ...meta.cases.map((r) => `| ${r.id} | ${r.platform} | ${r.verdict} | ${r.total === null ? 'n/a' : `${r.total}/${r.max}`} | ${Number.isFinite(r.fix_card_words) ? r.fix_card_words : 'none'} | ${cell(r.reasons.join('; '))} | ${r.tool_server ? `${r.tool_server.allowed} / ${r.tool_server.refused}` : 'n/a'} |`),
    '',
  ];
  return lines.join('\n');
}

function writeReport(dir, payload) {
  const results = { ...payload, label: LABEL };
  fs.writeFileSync(path.join(dir, 'results.json'), `${JSON.stringify(results, null, 2)}\n`);
  fs.writeFileSync(path.join(dir, 'report.md'), renderMarkdown(payload.summary, payload));
  return { json: path.join(dir, 'results.json'), markdown: path.join(dir, 'report.md') };
}

// Reads a baseline results.json: only ids and verdicts are used.
function readBaseline(file) {
  let data;
  try { data = JSON.parse(fs.readFileSync(file, 'utf8')); } catch { throw new Error('the baseline is not a readable JSON file'); }
  if (!data || !Array.isArray(data.cases) || !data.cases.every((c) => c && typeof c.id === 'string' && typeof c.verdict === 'string')) {
    throw new Error('the baseline is not a judged-eval results.json (cases with id and verdict)');
  }
  return { cases: data.cases.map((c) => ({ id: c.id, verdict: c.verdict })) };
}

function terminalLine(r) {
  return `${r.id} ${r.verdict} ${r.total === null ? 'n/a' : `${r.total}/${r.max}`}`;
}

module.exports = { LABEL, SMALL_PLATFORM_NOTE, ratio, percentile, summarize, renderMarkdown, writeReport, readBaseline, terminalLine };
