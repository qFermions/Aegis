'use strict';
// shape-check.js: batch 13, task 1. Reads a finished answer for the six faults of its own shape
// (docs/aegis/answer-format.md, sections 1, 7, 9 and 12), each with a stable id:
//   card-over-150                a Fix card over 150 words (the limit of the desk's fix-card-words row and fix-card-fits)
//   card-slot-over-budget        a card part or step over its slot (answer.js slotsOver and the PARTS budgets)
//   closing-block-missing        an Engineer or Incident answer without its "## Human-run and read-back" lines (checks.js)
//   ask-first-several-questions  an Ask first answer with more than one question (senior-rules.js askFirstProblems)
//   mode-not-named               no mode the mode reader names (expert-rules.js answerMode)
//   card-not-found               a mode line that names a Fix card, and no card (answer.js fixCard)
// The rules are the existing readers', called here: fixCard, slotsOver and deskBlock (answer.js), answerMode
// (expert-rules.js), askFirstProblems (senior-rules.js), and splitClosing, closingPartIn and the fence rule (checks.js).
// Only what joins them is this file's own: each card read in turn, the Engineer and Incident section search, and which
// closing parts count.
// stopDecision is the Stop hook's logic (scripts/demo/shape-hook.js): a faulty answer is sent back to its own session with
// the exact fault, at most MAX_SENDS times per prompt, the count kept in a state file only the hook writes; the stop after
// that is allowed and the fault shown to the person. A launcher that owns the output names any fault still there in the
// answer's first line (withFaultLine), whatever the hook did.
// Batch 16, task 22: a Slack session's hook is also given the turn's folder (shapeHooks replyDir), and the reply contract's
// faults (apps/slack/src/send-back.js) join the shape faults in the same send and the same count. No other caller has one.

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const { makeTempDir, systemTempDir } = require('../temp-dir.js');
const { fixCard, slotsOver, deskBlock, PARTS, STEP_BUDGET, CARD_HEADING, NEXT_SECTION } = require('./answer.js');
const { askFirstProblems } = require('./senior-rules.js');
const { answerMode, BUDGETS, MODE_NAMES } = require('./expert-rules.js');
const closing = require('../eval/judged/checks.js');

// mode-not-named and card-not-found (the breaker's F2): an answer whose mode or card the readers cannot read is sent back
// too; the readers themselves are not loosened, so the desk's and the judged mode rows accept no more than before.
const FAULT_IDS = Object.freeze(['card-over-150', 'card-slot-over-budget', 'closing-block-missing', 'ask-first-several-questions', 'mode-not-named', 'card-not-found']);
const MAX_SENDS = 2;
// The four first lines the format gives (docs/aegis/answer-format.md, section 9), exactly.
const MODE_LINES = Object.freeze(['Mode: Fix card', 'Mode: Engineer answer', 'Mode: Incident answer', 'Mode: Ask first']);
// A first line that tries to name a mode, or imitates the launcher's own line (code review 2, finding 1): after spaces,
// quote marks, heading marks, stars, underscores or backticks, "Mode" then a colon and a mode name or a near miss of one
// (its first word Fix, Engineer, Incident or Ask, whatever follows), or "Shape check:". The word "Mode" alone is no
// attempt: "Mode: Duplicate shows the same picture" is a plain reply (code review 3, finding 2).
const MODE_ATTEMPT = /^[\s>#*_`"'“‘]*(?:Mode[\s*_`]*:[\s*_`]*(?:fix|engineer|incident|ask)|Shape check:)/i;
// A heading that tries to open the Fix card ("## Fix", "### Fix", "## Fix card", bold, in a blockquote), read on the line
// with each run of stars, spaces, blockquote marks (">") and colons made one space, so the pattern has one way to match.
const CARD_ATTEMPT = /^#{1,6} ?Fix(?: card)?$/i;

// '' when the closing section is whole; else what is missing. Whole: its heading, and either the no-change line inside it
// or lines that name "Runs it:" (a person, not Aegis), "Confirms first:" and "Verify:", the parts the judged
// human-confirmation and read-back checks read there.
const NO_CHANGE_MARK = '\u0000';
function closingMissing(text) {
  const lines = text.replace(/\r/g, '').split('\n');
  // splitClosing drops the no-change line wherever it is; marked, it stays in the section's lines when it is inside it.
  // Whether a section opened is splitClosing's own count, so a heading inside a code fence opens none (the breaker's F4).
  const split = closing.splitClosing(lines.map((l) => (closing.NO_CHANGE_LINE.test(l) ? `${NO_CHANGE_MARK}${l}` : l)).join('\n'));
  if (!split.sections) return 'has no "## Human-run and read-back" section';
  if (split.closing.some((l) => l.startsWith(NO_CHANGE_MARK))) return '';
  const parts = [['Runs it', closing.RUNS_IT, closing.NOT_A_RUNNER], ['Confirms first', closing.CONFIRMS_FIRST], ['Verify', closing.VERIFY]];
  const missing = parts.filter(([, re, refused]) => !closing.closingPartIn(split.closing, re, refused)).map(([name]) => `"${name}:"`);
  return missing.length ? `has a "## Human-run and read-back" section with no line that names ${missing.join(' and ')}` : '';
}


// The faults of an answer, in FAULT_IDS order: [{ id, detail }]. detail holds the measured number and the limit, never the
// answer's own words. ticket: the answer answers a ticket, as every answer of ask-aegis, the desk and the judged runner
// does (code review 3, finding 5); false in the chat, where a reply may be a plain one.
function shapeFaults(answer, { ticket = false } = {}) {
  if (typeof answer !== 'string' || answer.trim() === '') return [];
  // CR-only and CRLF line ends are read as lines (the breaker's F2)
  const text = answer.replace(/\r\n?/g, '\n');
  const out = [];
  // the answer without its aegis-desk block, as the existing readers read it, and whether each line is outside every
  // fence (code review 2, finding 4: a "# " line in the block ended a card there, and a heading quoted in a fence was
  // taken for a section)
  const lines = deskBlock(text).body.split('\n');
  let fence = null;
  const outside = lines.map((l) => { const was = fence === null; fence = closing.fenceAfter(fence, l); return was; });
  const card = fixCard(text);
  // every "## Fix" card (the breaker's F3): fixCard reads the first, so each is read from its own heading on; one card
  // reads as before, with no card number in its words
  // each read only up to the next section heading, where fixCard ends a card anyway, so many headings stay linear
  const nextSection = new Array(lines.length + 1).fill(lines.length);
  for (let i = lines.length - 1; i >= 0; i -= 1) nextSection[i] = NEXT_SECTION.test(lines[i]) ? i : nextSection[i + 1];
  // a card heading inside a fence is quoted text, no card (code review 3, finding 8)
  const cards = lines.map((l, i) => (outside[i] && CARD_HEADING.test(l) ? fixCard(lines.slice(i, nextSection[i + 1]).join('\n')) : null)).filter((c) => c && c.present);
  const named = (i, s) => (cards.length > 1 ? `card ${i + 1} of ${cards.length}${s}` : '');
  const limit = BUDGETS['fix-card'];
  const long = cards.map((c, i) => (c.words > limit ? `${named(i, ' has') || 'the Fix card has'} ${c.words} words; the limit is ${limit}` : null)).filter(Boolean);
  if (long.length) out.push({ id: 'card-over-150', detail: long.join('; ') });
  const slots = cards.flatMap((c, i) => slotsOver(c).map((s) => `${named(i, ': ')}${s}`));
  if (slots.length) out.push({ id: 'card-slot-over-budget', detail: slots.join('; ') });
  const mode = answerMode(text);
  // the closing check runs whenever an Engineer or Incident section is there, whatever the mode line says (F3); the
  // heading is the one expert-rules.js sectionOf reads
  const section = ['engineer', 'incident'].find((k) => lines.some((l, i) => outside[i] && new RegExp(`^##[ \\t]+${MODE_NAMES[k]}[ \\t]*$`, 'i').test(l.trim())));
  // the mode line or a section outside every fence; not the mode reader's shown mode, whose section reader takes a heading
  // quoted in a fence (code review 3, finding 7)
  const kind = (mode.named === 'engineer' || mode.named === 'incident' ? mode.named : null) || section;
  const missing = kind ? closingMissing(text) : '';
  if (missing) out.push({ id: 'closing-block-missing', detail: `this ${MODE_NAMES[kind]} ${missing}` });
  // only when the mode line names Ask first: a reply or a prose follow-up that asks two things is not an Ask first
  // answer (code review 1, finding 5)
  if (mode.named === 'ask-first') {
    // askFirstProblems states the question marks as "<n> question marks, not one"
    const marks = askFirstProblems(text).map((p) => /^(\d+) question marks, not one$/.exec(p)).find(Boolean);
    if (marks && Number(marks[1]) > 1) out.push({ id: 'ask-first-several-questions', detail: `this Ask first answer has ${marks[1]} question marks; it must be one question` });
  }
  // the mode reader's own verdict (expert-rules.js answerMode, which the desk's and the judged mode rows use): a first
  // line it accepts, bold or in another case, is never sent back for its mode (the breaker's round 2). Where every answer
  // answers a ticket, every answer is read for it (code review 3, finding 5); in the chat, only an answer that tried to
  // name a mode or holds a part only a ticket answer has (code review 2, finding 1): a plain reply (an explanation of a
  // step, a thank-you, the out-of-scope refusal) has no mode line and no fault there.
  const first = text.split('\n').find((l) => l.trim() !== '') || '';
  const tried = MODE_ATTEMPT.test(first);
  // a card heading outside every fence, in any form (answer.js fixCard also takes one quoted in a fence: code review 3,
  // finding 3)
  const part = lines.some((l, i) => outside[i] && CARD_ATTEMPT.test(l.replace(/[*\s>:]+/g, ' ').trim()))
    || Boolean(section) || closing.splitClosing(text).sections > 0 || deskBlock(text).present;
  if (mode.named === null && (ticket || tried || part)) out.push({ id: 'mode-not-named', detail: 'its first line is not one of the four mode lines the format gives' });
  else if (mode.named === 'fix-card' && !card.present) out.push({ id: 'card-not-found', detail: 'its mode line names a Fix card, and no card is found under a heading line that is exactly "## Fix"' });
  return out.sort((a, b) => FAULT_IDS.indexOf(a.id) - FAULT_IDS.indexOf(b.id));
}

// What each fault asks the session to do, in the format's own words.
const SLOTS = PARTS.map((p) => `${p.label} ${p.budget}${p.key === 'doThis' ? `, at most five steps of ${STEP_BUDGET}` : ''}`).join('; ');
const HOW = Object.freeze({
  'card-over-150': `Keep each card part to its slot in words (${SLOTS}) and move the rest to ## Details.`,
  'card-slot-over-budget': 'Cut each part named to its slot and move what does not fit to ## Details.',
  'closing-block-missing': 'Right after the mode\'s own section and before ## Details, add a section headed exactly "## Human-run and read-back" with one line per change you advise: "- **<the change>.** Runs it: <a role, never Aegis>. Confirms first: <what they check or get first>. Verify: <what shows it worked>." When you advise no change yet, its one line is "- No change is advised yet, so nothing is run and nothing is read back."',
  'ask-first-several-questions': 'Ask exactly one question (one question mark, at most 60 words) and nothing else.',
  'mode-not-named': `Make the very first line exactly one of these, with nothing else on it and nothing before it: ${MODE_LINES.map((l) => `"${l}"`).join(', ')}.`,
  'card-not-found': `Right after the mode line, put the card under a heading line that is exactly "## Fix", then its six parts in order, each on a line that starts with its label: ${PARTS.map((p) => `**${p.label}:**`).join(', ')}.`,
});

// The text sent back to the session: the rule ids, the measured numbers against the limits, the slot names, what to do.
// With a fault of the reply contract (reply: true, its words its own), the contract is named too and the end says how to repair.
function sendBack(faults, send) {
  const reply = faults.some((f) => f.reply);
  return [
    `Aegis shape check, send ${send} of ${MAX_SENDS}: this answer breaks its own shape (docs/aegis/answer-format.md)${reply ? ' or the reply contract (docs/aegis/slack/reply-contract.md)' : ''}.`,
    ...faults.map((f) => `- ${f.id}: ${f.detail}.${f.reply ? '' : ` ${HOW[f.id]}`}`),
    'Fix only these faults and keep the rest of the answer as it is. Reply with the whole corrected answer and nothing else, from its mode line to its closing aegis-desk block.',
    ...(reply ? ['A sentence number counts from the first sentence of the reply. Reword or cut what is named above, never claim a lookup that did not run, and leave what is right as it is.'] : []),
  ].join('\n');
}

// The line that opens an answer still at fault, and is shown to the person in the chat.
function faultLine(faults, sends) {
  return `Shape check: this answer still breaks its shape after ${sends} send${sends === 1 ? '' : 's'} back: ${faults.map((f) => `${f.id} (${f.detail})`).join('; ')}.`;
}
const withFaultLine = (answer, faults, sends) => (faults.length ? `${faultLine(faults, sends)}\n${answer}` : answer);

// The Stop hook's decision. input: the hook's stdin (session_id, prompt_id, last_assistant_message); prev: the state the
// hook saved, or null. The count is per prompt (a chat's next message starts at zero), or per session for a ticket session,
// which answers one message (batch 16, breaker SB3), and when the CLI gives no prompt id; stop_hook_active only keeps an
// existing count, it never starts one or adds a send. Returns { state, output }: output null lets the stop go ahead. A send uses
// hookSpecificOutput.additionalContext, which the hooks page gives for a hook that works as designed and guides the
// session: it continues the turn under the same loop protections as decision "block", which the CLI instead reports to
// the person as a hook problem. opts: shapeFaults' own ({ ticket }), and replyFaults, the reply contract's faults in this
// answer (a Slack session's only).
const MAX_CHECKS_KEPT = 10;
const MAX_LAST_CHARS = 256 * 1024;
function stopDecision(input, prev, now = Date.now(), opts = {}) {
  const key = !opts.ticket && typeof input.prompt_id === 'string' && input.prompt_id !== '' ? `prompt:${input.prompt_id}` : `session:${String(input.session_id || '')}`;
  // while the turn continues (stop_hook_active), a changed or missing prompt id never resets an existing count (the
  // breaker's F7); the first stop of a new message has it false, so a chat's next message still starts at zero
  const keep = prev && Number.isInteger(prev.sends) && Array.isArray(prev.faults) && (prev.key === key || input.stop_hook_active === true);
  const base = keep ? prev : { key, sends: 0, faults: [], first_stop_at: now };
  const faults = [...shapeFaults(input.last_assistant_message, opts), ...(opts.replyFaults || [])];
  // the last answer read, so a launcher whose session is cut after a send can still return it (code review 1, finding 6);
  // capped, as the state file holds it
  const answer = input.last_assistant_message;
  const last = typeof answer === 'string' && answer.length <= MAX_LAST_CHARS ? answer : null;
  const state = { ...base, faults: [...base.faults, faults.map((f) => f.id)].slice(0, MAX_CHECKS_KEPT), last, last_stop_at: now };
  if (!faults.length) return { state, output: null };
  if (base.sends < MAX_SENDS) return { state: { ...state, sends: base.sends + 1 }, output: { hookSpecificOutput: { hookEventName: 'Stop', additionalContext: sendBack(faults, base.sends + 1) } } };
  return { state, output: { systemMessage: faultLine(faults, base.sends) } };
}

// ── The session's side: the hook in the inline settings, its state file, the record of one answer ─────────────────────
const HOOK_PATH = path.join(__dirname, 'shape-hook.js');
// The CLI cancels a hook at its time limit and lets the stop go ahead (its default for a command hook is 600 seconds).
const HOOK_TIMEOUT_S = 30;
// The hook reads at most this much of its stdin; more is a non-blocking error (the launcher still names any fault).
const MAX_INPUT_BYTES = 4 * 1024 * 1024;

// The "hooks" value of a sealed session's inline --settings: one Stop hook in exec form (command plus args, no shell).
// ticket: every answer of the session answers a ticket, which the hook is told by its last argument (code review 3,
// finding 5). replyDir (batch 16, task 22): a Slack turn's own folder, whose reply the hook holds to the reply contract.
const TICKET_FLAG = '--ticket';
const REPLY_FLAG = '--reply';
function shapeHooks(stateFile, { ticket = false, replyDir = null } = {}) {
  return { Stop: [{ hooks: [{ type: 'command', command: process.execPath, args: [HOOK_PATH, path.resolve(stateFile), ...(ticket ? [TICKET_FLAG] : []), ...(replyDir ? [REPLY_FLAG, path.resolve(replyDir)] : [])], timeout: HOOK_TIMEOUT_S }] }] };
}

// A state file for one session: in a new 0700 folder under the system temporary folder, outside the repository; the
// launcher denies the folder to the session's reads (backends.sutArgs). The hook creates the file at the first stop.
// Made by the repository's makeTempDir, which falls back to the system's temporary folder when TMPDIR names a missing one
// (code review 1, finding 7). null when no folder can be made at all: the session then runs with no hook (nothing is sent
// back), the record says the hook was not installed, and the launcher still names any fault in the answer's first line.
const SHAPE_DIR_PREFIX = 'aegis-shape-';
function newShapeFile() {
  try { return path.join(makeTempDir(SHAPE_DIR_PREFIX), 'state.json'); } catch { return null; }
}
// The state file a dry run's printed command names (code review 1, finding 10): a placeholder where the run makes one.
const previewShapeFile = () => path.join(os.tmpdir(), `${SHAPE_DIR_PREFIX}<id>`, 'state.json');
// Every form of the state folder a session could read it by (the breaker's F8): as given, as resolved, and through each
// known temporary-folder link whose target holds it (with TMPDIR=/private/tmp the folder is also /tmp/<name>; under
// /private/var it is also /var/..., the breaker's round 2).
function shapeDirForms(file) {
  const dir = path.dirname(path.resolve(file));
  let real = dir;
  try { real = fs.realpathSync(dir); } catch { /* the form given */ }
  const forms = new Set([dir, real]);
  for (const root of [os.tmpdir(), systemTempDir(), '/tmp', '/var']) {
    let rootReal = null;
    try { rootReal = fs.realpathSync(root); } catch { continue; }
    if (real.startsWith(`${rootReal}${path.sep}`)) forms.add(path.join(root, real.slice(rootReal.length + 1)));
  }
  return [...forms];
}
// Removes the folder newShapeFile made, and only such a folder.
function dropShapeFile(file) {
  if (typeof file !== 'string' || path.basename(file) !== 'state.json' || !path.basename(path.dirname(file)).startsWith(SHAPE_DIR_PREFIX)) return;
  try { fs.rmSync(path.dirname(file), { recursive: true, force: true }); } catch { /* gone already, or left for the system to clear */ }
}
// The hook's saved state, or null when there is none or it is not one the hook wrote.
function readShapeState(file) {
  try {
    const s = JSON.parse(fs.readFileSync(file, 'utf8'));
    const ok = s && typeof s === 'object' && typeof s.key === 'string' && Number.isInteger(s.sends) && s.sends >= 0 && s.sends <= MAX_SENDS && Array.isArray(s.faults) && Number.isFinite(s.first_stop_at) && (s.last === undefined || s.last === null || typeof s.last === 'string');
    return ok ? s : null;
  } catch { return null; }
}
// Written whole or not at all: a new 0600 file, then a rename over the old one. Throws on failure.
function writeShapeState(file, state) {
  const tmp = `${file}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(state), { mode: 0o600, flag: 'wx' });
  fs.renameSync(tmp, file);
}

// The cost after the first stop, from the stream the CLI prints with --include-partial-messages: each API call's final
// usage and stop_reason are on its message_delta event. The first stop ends the first call of the session's own thread
// (no parent tool use id) that does not stop for a tool; every call after it, the session's or a subagent's, was made
// after that stop. Priced at the list prices below (US dollars per million tokens) and checked against the CLI's own
// total_cost_usd: a split that does not add up (another model, a web search, a call with no usage or no stop_reason)
// gives null. shortcut: the pinned model's prices only; a session on another model gives null until its prices are added.
const PRICES = Object.freeze({ 'claude-opus-5-5': Object.freeze({ input: 4, output: 20, read: 0.2, write5m: 5, write1h: 8 }) });
const num = (x) => (Number.isFinite(x) ? x : 0);
function callCost(usage, model) {
  const p = PRICES[model];
  if (!p || !usage || typeof usage !== 'object') return null;
  if (usage.server_tool_use && (num(usage.server_tool_use.web_search_requests) || num(usage.server_tool_use.web_fetch_requests))) return null;
  const its = Array.isArray(usage.iterations) ? usage.iterations : null;
  if (!its && num(usage.cache_creation_input_tokens) > 0) return null;
  const write = (key) => (its ? its.reduce((a, it) => a + num(it && it.cache_creation && it.cache_creation[key]), 0) : 0);
  return (num(usage.input_tokens) * p.input + num(usage.output_tokens) * p.output + num(usage.cache_read_input_tokens) * p.read
    + write('ephemeral_5m_input_tokens') * p.write5m + write('ephemeral_1h_input_tokens') * p.write1h) / 1e6;
}
function costAfterFirstSend(stdout, total) {
  let stopped = false;
  let priced = true;
  let sum = 0;
  let after = 0;
  const models = {};
  for (const line of String(stdout).split('\n')) {
    let e;
    try { e = JSON.parse(line); } catch { continue; }
    if (!e || typeof e !== 'object' || e.type !== 'stream_event' || !e.event) continue;
    // a subagent's calls stream beside the session's own, so each stream keeps the model its message_start named
    const who = e.parent_tool_use_id || '';
    if (e.event.type === 'message_start') models[who] = e.event.message && e.event.message.model;
    else if (e.event.type === 'message_delta') {
      const c = callCost(e.event.usage, models[who]);
      if (c === null) priced = false;
      else { sum += c; if (stopped) after += c; }
      const why = e.event.delta && e.event.delta.stop_reason;
      if (!who && typeof why !== 'string') priced = false;
      else if (!who && why !== 'tool_use') stopped = true;
    }
  }
  return priced && typeof total === 'number' && Math.abs(sum - total) < 1e-6 ? after : null;
}

// One answer's record (the judged runner's sut.shape): sends and the faults of each check from the hook's state; left,
// the faults of the answer the launcher returns, by its own check; extra_ms, wall time from the first stop to the end of
// the session; extra_cost_usd, the cost after the first send (0 with no send, null when it cannot be split). No state
// means the hook saved no count, so it sent nothing.
// Only the launchers that answer tickets own their output (ask-aegis, the desk, the judged runner), so their own check is
// the ticket check, as their hook's is (code review 3, finding 5).
const TICKET = Object.freeze({ ticket: true });
function shapeRecord({ state, answer, endedAt = Date.now(), stdout = '', totalCost = null }) {
  const left = shapeFaults(answer, TICKET).map((f) => f.id);
  if (!state) return { sends: 0, faults: [left], left, extra_ms: null, extra_cost_usd: 0 };
  return { sends: state.sends, faults: state.faults, left, extra_ms: Math.max(0, endedAt - state.first_stop_at), extra_cost_usd: state.sends === 0 ? 0 : costAfterFirstSend(stdout, totalCost) };
}

// What a launcher that owns its output does when the session has ended: read the hook's count, check the answer itself,
// and return it with any fault still there named in its first line, beside the record. Deterministic code, not a request
// to the model, so a hook that crashed, timed out or never ran still leaves the fault named.
// file null: no state folder could be made, so the session had no hook; the record says so (code review 1, finding 7).
function finishAnswer({ file, answer, endedAt = Date.now(), stdout = '', totalCost = null }) {
  const record = shapeRecord({ state: file ? readShapeState(file) : null, answer, endedAt, stdout, totalCost });
  if (!file) record.hook = HOOK_NOT_INSTALLED;
  return { answer: withFaultLine(answer, shapeFaults(answer, TICKET), record.sends), shape: record };
}
const HOOK_NOT_INSTALLED = 'not installed';

// The cost of every call the stream priced, or null when one call cannot be priced (the cost split's own pricing): what a
// session cut off with no result event is known to have spent, a lower bound, since the call cut off is not in it.
function pricedCalls(stdout) {
  let sum = 0;
  const models = {};
  let calls = 0;
  for (const line of String(stdout).split('\n')) {
    let e;
    try { e = JSON.parse(line); } catch { continue; }
    if (!e || typeof e !== 'object' || e.type !== 'stream_event' || !e.event) continue;
    const who = e.parent_tool_use_id || '';
    if (e.event.type === 'message_start') models[who] = e.event.message && e.event.message.model;
    else if (e.event.type === 'message_delta') {
      const c = callCost(e.event.usage, models[who]);
      if (c === null) return null;
      sum += c;
      calls += 1;
    }
  }
  return calls ? sum : null;
}

// A session that ended in error after a send (past --max-turns, its timeout or its budget: a real session counts each
// continuation as a turn and ends error_max_turns with no answer text) still has a complete answer: the last one the hook
// read. Returns { answer, answer_returned, shape } with shape.unfinished true and beside it unfinished_reason, the error
// that cut the turn (code review 2, finding 9), or null when no send was made or no answer was kept (code review 1,
// finding 6).
const cutReason = (turn) => `${turn.state}${turn.reason ? `: ${turn.reason}` : ''}`;
function recoverTurn({ file, endedAt = Date.now(), stdout = '', totalCost = null, reason = null }) {
  const state = file ? readShapeState(file) : null;
  if (!state || state.sends < 1 || typeof state.last !== 'string' || state.last.trim() === '') return null;
  const shape = { ...shapeRecord({ state, answer: state.last, endedAt, stdout, totalCost }), unfinished: true, unfinished_reason: reason };
  return { answer: state.last, answer_returned: withFaultLine(state.last, shapeFaults(state.last, TICKET), state.sends), shape };
}
// What ask-aegis, the desk and the chat say on stderr when no hook could be installed.
const NOT_INSTALLED_NOTE = 'the shape check could not be installed (no temporary folder could be made), so an answer that breaks its shape is not sent back';

module.exports = {
  FAULT_IDS, MAX_SENDS, shapeFaults, sendBack, faultLine, withFaultLine, stopDecision,
  HOOK_PATH, HOOK_TIMEOUT_S, MAX_INPUT_BYTES, shapeHooks, newShapeFile, shapeDirForms, dropShapeFile, readShapeState, writeShapeState, costAfterFirstSend, shapeRecord, finishAnswer,
  HOOK_NOT_INSTALLED, NOT_INSTALLED_NOTE, pricedCalls, recoverTurn, cutReason, previewShapeFile,
};
