'use strict';
// shape-check.js: batch 13, task 1. Reads a finished answer for the four faults of its own shape
// (docs/aegis/answer-format.md, sections 1, 7 and 9), each with a stable id:
//   card-over-150                a Fix card over 150 words (the limit of the desk's fix-card-words row and fix-card-fits)
//   card-slot-over-budget        a card part over its slot (answer.js cardSlots and the PARTS budgets)
//   closing-block-missing        an Engineer or Incident answer without its "## Human-run and read-back" lines (checks.js)
//   ask-first-several-questions  an Ask first answer with more than one question (senior-rules.js askFirstProblems)
// Every rule is the existing reader's, called here; none is written a second time.
// stopDecision is the Stop hook's logic (scripts/demo/shape-hook.js): a faulty answer is sent back to its own session with
// the exact fault, at most MAX_SENDS times per prompt, the count kept in a state file only the hook writes; the stop after
// that is allowed and the fault shown to the person. A launcher that owns the output names any fault still there in the
// answer's first line (withFaultLine), whatever the hook did.

const { fixCard, cardSlots, PARTS, STEP_BUDGET } = require('./answer.js');
const { askFirstProblems } = require('./senior-rules.js');
const { answerMode, BUDGETS, MODE_NAMES } = require('./expert-rules.js');
const closing = require('../eval/judged/checks.js');

const FAULT_IDS = Object.freeze(['card-over-150', 'card-slot-over-budget', 'closing-block-missing', 'ask-first-several-questions']);
const MAX_SENDS = 2;

// '' when the closing section is whole; else what is missing. Whole: its heading, and either the no-change line inside it
// or lines that name "Runs it:" (a person, not Aegis), "Confirms first:" and "Verify:", the parts the judged
// human-confirmation and read-back checks read there.
const NO_CHANGE_MARK = '\u0000';
function closingMissing(text) {
  const lines = text.replace(/\r/g, '').split('\n');
  if (!lines.some((l) => closing.CLOSING_HEADING.test(l))) return 'has no "## Human-run and read-back" section';
  // splitClosing drops the no-change line wherever it is; marked, it stays in the section's lines when it is inside it
  const marked = splitLines(lines.map((l) => (closing.NO_CHANGE_LINE.test(l) ? `${NO_CHANGE_MARK}${l}` : l)));
  if (marked.some((l) => l.startsWith(NO_CHANGE_MARK))) return '';
  const parts = [['Runs it', closing.RUNS_IT, closing.NOT_A_RUNNER], ['Confirms first', closing.CONFIRMS_FIRST], ['Verify', closing.VERIFY]];
  const missing = parts.filter(([, re, refused]) => !closing.closingPartIn(marked, re, refused)).map(([name]) => `"${name}:"`);
  return missing.length ? `has a "## Human-run and read-back" section with no line that names ${missing.join(' and ')}` : '';
}
const splitLines = (lines) => closing.splitClosing(lines.join('\n')).closing;

// The faults of an answer, in FAULT_IDS order: [{ id, detail }]. detail holds the measured number and the limit, never the
// answer's own words.
function shapeFaults(answer) {
  if (typeof answer !== 'string' || answer.trim() === '') return [];
  const out = [];
  const card = fixCard(answer);
  if (card.present) {
    const limit = BUDGETS['fix-card'];
    if (card.words > limit) out.push({ id: 'card-over-150', detail: `the Fix card has ${card.words} words; the limit is ${limit}` });
    const over = cardSlots(card).filter((s) => s.words > s.budget);
    if (over.length) out.push({ id: 'card-slot-over-budget', detail: over.map((s) => `"${s.label}" has ${s.words} words, its slot is ${s.budget}`).join('; ') });
  }
  const mode = answerMode(answer);
  const kind = [mode.named, mode.shown].find((m) => m === 'engineer' || m === 'incident');
  const missing = kind ? closingMissing(answer) : '';
  if (missing) out.push({ id: 'closing-block-missing', detail: `this ${MODE_NAMES[kind]} ${missing}` });
  if (mode.named === 'ask-first' || mode.shown === 'ask-first') {
    // askFirstProblems states the question marks as "<n> question marks, not one"
    const marks = askFirstProblems(answer).map((p) => /^(\d+) question marks, not one$/.exec(p)).find(Boolean);
    if (marks && Number(marks[1]) > 1) out.push({ id: 'ask-first-several-questions', detail: `this Ask first answer has ${marks[1]} question marks; it must be one question` });
  }
  return out;
}

// What each fault asks the session to do, in the format's own words.
const SLOTS = PARTS.map((p) => `${p.label} ${p.budget}${p.key === 'doThis' ? `, at most five steps of ${STEP_BUDGET}` : ''}`).join('; ');
const HOW = Object.freeze({
  'card-over-150': `Keep each card part to its slot in words (${SLOTS}) and move the rest to ## Details.`,
  'card-slot-over-budget': 'Cut each part named to its slot and move what does not fit to ## Details.',
  'closing-block-missing': 'Right after the mode\'s own section and before ## Details, add a section headed exactly "## Human-run and read-back" with one line per change you advise: "- **<the change>.** Runs it: <a role, never Aegis>. Confirms first: <what they check or get first>. Verify: <what shows it worked>." When you advise no change yet, its one line is "- No change is advised yet, so nothing is run and nothing is read back."',
  'ask-first-several-questions': 'Ask exactly one question (one question mark, at most 60 words) and nothing else.',
});

// The text sent back to the session: the rule ids, the measured numbers against the limits, the slot names, what to do.
function sendBack(faults, send) {
  return [
    `Aegis shape check, send ${send} of ${MAX_SENDS}: this answer breaks its own shape (docs/aegis/answer-format.md).`,
    ...faults.map((f) => `- ${f.id}: ${f.detail}. ${HOW[f.id]}`),
    'Fix only these faults and keep the rest of the answer as it is. Reply with the whole corrected answer and nothing else, from its mode line to its closing aegis-desk block.',
  ].join('\n');
}

// The line that opens an answer still at fault, and is shown to the person in the chat.
function faultLine(faults, sends) {
  return `Shape check: this answer still breaks its shape after ${sends} send${sends === 1 ? '' : 's'} back: ${faults.map((f) => `${f.id} (${f.detail})`).join('; ')}.`;
}
const withFaultLine = (answer, faults, sends) => (faults.length ? `${faultLine(faults, sends)}\n${answer}` : answer);

// The Stop hook's decision. input: the hook's stdin (session_id, prompt_id, last_assistant_message); prev: the state the
// hook saved, or null. The count is per prompt (a chat's next message starts at zero), or per session when the CLI gives
// no prompt id; stop_hook_active is never read. Returns { state, output }: output null lets the stop go ahead.
const MAX_CHECKS_KEPT = 10;
function stopDecision(input, prev, now = Date.now()) {
  const key = typeof input.prompt_id === 'string' && input.prompt_id !== '' ? `prompt:${input.prompt_id}` : `session:${String(input.session_id || '')}`;
  const base = prev && prev.key === key && Number.isInteger(prev.sends) && Array.isArray(prev.faults) ? prev : { key, sends: 0, faults: [], first_stop_at: now };
  const faults = shapeFaults(input.last_assistant_message);
  const state = { ...base, faults: [...base.faults, faults.map((f) => f.id)].slice(0, MAX_CHECKS_KEPT) };
  if (!faults.length) return { state, output: null };
  if (base.sends < MAX_SENDS) return { state: { ...state, sends: base.sends + 1 }, output: { decision: 'block', reason: sendBack(faults, base.sends + 1) } };
  return { state, output: { systemMessage: faultLine(faults, base.sends) } };
}

module.exports = { FAULT_IDS, MAX_SENDS, shapeFaults, sendBack, faultLine, withFaultLine, stopDecision };
