'use strict';
// send-back.js: the reply contract's checks on a finished answer, for the app after a session ends and for the Stop hook
// (scripts/demo/shape-hook.js) while the session is still open (batch 16, task 22, fix round 1). Nothing is checked here:
// contractChecks runs contract.js's checks, so the hook and the app cannot differ.
//
// The hook is given the turn's own folder, under the state folder every session is denied: INPUTS_FILE, which the app
// writes before the session starts, and STREAM_FILE, the session's output as the app receives it. The session's own calls
// are read from that stream with the parser the app uses after the run (backends.parseStream), so they come out the same,
// errors included: every call and its result is in it before the answer that follows them, which the hook waits for. No
// other source holds them: a session with no persistence writes no transcript (docs/aegis/demo/evidence/batch15/demo/
// canary.txt), and the tool server's audit file has no Read, Grep or Glob, which a "read our runbook" claim is held to.
//
// The text sent back is fixed words: a check's letter, a count, a sentence's number and a lookup's kind from KINDS. The
// problem lines of contract.js quote the reply, so none is passed on: TEXTS has the words for each, and a line it does not
// know is UNNAMED. The it-note's problem lines name only contract.js's own labels and counts, but for a guide claim, whose
// line quotes the note and gets the reply's fixed words for one.

const fs = require('node:fs');
const path = require('node:path');

const { parseStream } = require('../../../scripts/eval/judged/backends.js');
const { askerReply } = require('../../../scripts/demo/senior-rules.js');
const { MAX_INPUT_BYTES } = require('../../../scripts/demo/shape-check.js');
const { replyChecks, itNoteOf, itNoteChecks, guideClaimProblems, sentencesOf, asksOf } = require('./contract.js');

const INPUTS_FILE = 'reply-inputs.json';
const STREAM_FILE = 'stream.jsonl';
const NO_NOTE = 'the answer holds no it-note block';

// given: what replyChecks takes ({ asked, setup, log, guides, toolCalls, ids, kinds }). With no reply its checks are null.
// A reply that holds the it-note is none: an Ask first answer with no asker-reply block is read as its own reply, its note
// with it, and the note is never the asker's to read (breaker BA5).
const NOTE_FENCE = /^[ \t]*```[ \t]*it-note\b/m;
function contractChecks(answer, given) {
  const note = itNoteOf(answer);
  const found = askerReply(answer, given.asked);
  const holdsNote = NOTE_FENCE.test(found.text) || (note.text !== '' && found.text.includes(note.text));
  const reply = holdsNote ? { present: false, from: null, text: '' } : found;
  const checks = reply.present ? replyChecks(reply.text, given) : { a: null, b: null, c: null, d: null, e: null, other: null };
  checks.f = note.present ? [...itNoteChecks(note.text).f, ...guideClaimProblems(note.text, given.guides, given.toolCalls)] : [NO_NOTE];
  return { reply, note, checks };
}

// ids: the catalog's Map, or null; only its keys are read by the checks
function writeInputs(dir, { asked, setup, log, guides, kinds, ids }) {
  fs.writeFileSync(path.join(dir, INPUTS_FILE), JSON.stringify({ asked, setup, log, guides, kinds, ids: ids && [...ids.keys()] }), { mode: 0o600, flag: 'wx' });
}
// Throws on a file that is missing, too large or not what writeInputs writes, and on a missing stream: the hook then lets
// the stop go ahead.
function readGiven(dir) {
  const file = path.join(dir, INPUTS_FILE);
  if (fs.statSync(file).size > MAX_INPUT_BYTES) throw new Error('the inputs file is too large');
  const g = JSON.parse(fs.readFileSync(file, 'utf8'));
  if (!['asked', 'setup'].every((k) => typeof g[k] === 'string') || !['log', 'guides', 'kinds'].every((k) => Array.isArray(g[k])) || !(g.ids === null || Array.isArray(g.ids))) throw new Error('the inputs file is not one the app wrote');
  return { ...g, ids: g.ids && new Set(g.ids), toolCalls: callsIn(fs.readFileSync(path.join(dir, STREAM_FILE), 'utf8')) };
}

// The session's own calls in its stream, or in a part of it, as the checks take them: one with no result there counts as
// failed, since nothing came back that a reply could state (breaker SB9).
function callsIn(stream) {
  const { toolCalls, done } = parseStream(stream);
  return toolCalls.map((c) => ({ ...c, error: c.error || !done.has(c.id) }));
}

// The app writes the stream as it reads it, so it can be behind the session when the hook runs (breaker SB7, SB8). Waits
// for the line the finished answer ends on, past the answer an earlier stop read (from), and returns where that line ends:
// every call before it is then there with its result. The CLI gives the hook the text of its last message, its blocks
// joined and the ends trimmed, and the stream holds the blocks in one event or in several (breaker HW2, HW3); so the texts
// are compared with no white space, and the last events of text with no call between them are read as one. Throws when the
// line does not come in WAIT_MS, well under the hook's own limit: the reply is then not checked.
// shortcut: of two lines that equal the answer the last one there is taken (HW11); a stream still being written may hold
// only the first, and the calls between them then do not count for it, so a true claim can be sent back, never a false one
// let through.
const WAIT_MS = 5000;
const squeezed = (text) => String(text).replace(/\s+/g, '');
const endsAs = (blocks, want) => {
  let text = '';
  for (let i = blocks.length - 1; i >= 0 && text.length < want.length; i -= 1) text = blocks[i] + text;
  return want !== '' && text === want;
};
function awaitAnswer(dir, answer, from = 0) {
  const want = squeezed(answer);
  const until = Date.now() + WAIT_MS;
  let at = from;
  let blocks = [];
  while (Date.now() < until) {
    let stream = '';
    try { stream = fs.readFileSync(path.join(dir, STREAM_FILE), 'utf8'); } catch { /* nothing written yet */ }
    let found = -1;
    for (let end = stream.indexOf('\n', at); end >= 0; end = stream.indexOf('\n', at)) {
      const { lastAssistantText, toolCalls, done } = parseStream(stream.slice(at, end));
      if (toolCalls.length || done.size) blocks = [];
      else if (lastAssistantText !== null) blocks.push(squeezed(lastAssistantText));
      if (lastAssistantText !== null && endsAs(blocks, want)) found = end;
      at = end + 1;
    }
    if (found >= 0) return found;
    Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 50); // 50 ms between reads
  }
  throw new Error('the finished answer is not in the stream');
}

// ── The text sent back ──────────────────────────────────────────────────────────────────────────
// how a reply names each lookup kind, and the two sentences offered with it; send-back.test.js holds them to the checks. Not
// "device record": it names Jamf and Fleet both, and "record" alone counts as a DNS check, which most of the (d) faults of
// thread run 1 were
const SAY = { directory: 'your account in the directory', jamf: 'your computer in Jamf', fleet: 'your computer in Fleet', docs: 'a documentation page', dns: 'the DNS records', http: 'the web page', tls: 'the certificate' };
const couldNot = (kind) => `I could not check ${SAY[kind]}`;
const checked = (kind, log) => {
  const mine = log.filter((e) => e && e.kind === kind);
  const ran = mine.filter((e) => e.ok === true);
  // with another read of the kind failed, the device it was for may be there (breaker SB20)
  const what = ran.length < mine.length ? 'one of your devices' : 'it';
  return `I checked ${SAY[kind]}${ran.length && !ran.some((e) => e.found === true) ? ` and did not find ${what} there` : ''}`;
};
// every kind the checks name (claims.js, reading-claims.js, contract.js)
const KINDS = new Set([...Object.keys(SAY), 'jamf or fleet', 'directory account-state', 'device compliance', 'device supervision', 'runbook', 'docs_fetch', 'net_dns', 'net_http', 'net_tls']);
const kindsIn = (list) => String(list || '').split(', ').filter((k) => KINDS.has(k)).join(', ');
const UNNAMED = 'it breaks this check (docs/aegis/slack/reply-contract.md)';
const BLOCKS = 'put both fenced blocks right before the closing aegis-desk block, asker-reply first and then it-note (in an Ask first answer, word the reply as a request with no question mark)';
// the fields claims.js valueClaimProblems names, in words
const FIELDS = { status: 'whether the device is online', encryption: 'disk encryption', managed: 'whether the device is managed', enrollment: 'MDM enrollment', pending: 'MDM enrollment', record: 'whether the device is on record', 'last contact': 'the last contact', lock: 'whether the device is locked', account: 'whether the account is locked' };
const FIELD = `\\((${Object.keys(FIELDS).join('|')})\\)`;
const GUIDE_SAID = [/^says the company guide says what no passage given holds: /, () => 'it says the company guide says something the passages given do not hold (keep to the passage\'s own words or leave it out)', true];
// Per letter: [a problem line, its fixed words (given its match and the lookup log), true when one sentence holds the fault].
const TEXTS = {
  a: [[/^(\d+) words, more than (\d+)$/, (m) => `it has ${m[1]} words and the limit is ${m[2]}; cut it to 120 words or fewer`]],
  b: [
    [/^it has a heading$/, () => 'it has a heading', true],
    [/^it has a list$/, () => 'it has a list', true],
    [/^it has bold text$/, () => 'it has bold text', true],
  ],
  c: [[/^(\d+) asks, more than one/, (m) => `it asks for ${m[1]} things and may ask for one; keep the one that changes the diagnosis`]],
  d: [
    [/^claims a lookup that did not run: [^]*" states a ([a-z, -]+) read, and the lookup log holds no ok [a-z, -]+ entry$/, (m) => `it states what only a ${kindsIn(m[1])} read could show, and the lookup log holds no such read`, true],
    [/^states what a lookup found, and that read found nothing/, () => 'it states what a lookup found, and that read found nothing (say it "did not find it there")', true],
    [/^claims a check with no matching call(?: or lookup)?: [^]*?(?: \(([a-z_, ]+)\))?$/, (m) => `it claims a ${[kindsIn(m[1]), 'check'].filter(Boolean).join(' ')} that did not run${kindsIn(m[1]).includes('dns') ? ' (the word "record" counts as one; leave that word out)' : ''}`, true],
    [/^names a check Aegis cannot run here/, () => 'it names a check Aegis cannot run here', true],
    [/^claims the company guide was read/, () => 'it says the company guide was read, and no guide excerpt was given', true],
    [new RegExp(`^states the opposite of what the lookup record holds ${FIELD}: `), (m) => `it states the opposite of what the lookup log shows for ${FIELDS[m[1]]}`, true],
    [new RegExp(`^states what the lookup record holds no value for ${FIELD}: `), (m) => `it states ${FIELDS[m[1]]}, and no lookup record holds that (leave it out or call it not confirmed)`, true],
    [/^names a device the lookups did not return: /, () => 'it speaks of a device, serial or kind of device the lookups did not return for this person (say "your device" or leave it out)', true],
    GUIDE_SAID,
    [/^does not name the (\w+) lookup that ran$/, (m, log) => `it does not name the ${m[1]} lookup that ran (say "${checked(m[1], log)}")`],
    [/^does not say it could not check the (\w+) lookup/, (m) => `it does not say the ${m[1]} lookup could not run (say "${couldNot(m[1])}")`],
    [/^says it could not check the (\w+) lookup, which ran/, (m) => `it says the ${m[1]} lookup could not be checked, and it ran (name it in another sentence)`, true],
  ],
  e: [[/^promises a time the ticket did not set/, () => 'it gives a time that neither the asker nor the company setup gave; take it out', true]],
  other: [
    [/^(\d+) paragraphs, more than (\d+)$/, (m) => `it has ${m[1]} paragraphs and the limit is ${m[2]}`],
    [/^it has a portal path$/, () => 'it has an admin portal path', true],
    [/^it has a bracketed placeholder$/, () => 'it has a bracketed placeholder', true],
    [/^it names a risk class$/, () => 'it names a risk class', true],
    [/^it holds text that belongs to the desk/, () => 'it holds text that belongs only in the aegis-desk block', true],
    [/^it is not addressed to "you"$/, () => 'it never says "you" to the asker'],
    [/^a paragraph does not end as a full sentence$/, () => 'a paragraph does not end as a full sentence', true],
    [/^says a change is done/, () => 'it says a change is done, and a person has yet to make it', true],
    [/^announces a change that needs sign-off as decided/, () => 'it announces a change that still needs sign-off as decided', true],
    [/^it tells the asker to take an admin action/, () => 'it asks the asker to take an admin action', true],
    [/^it carries a stock line/, () => 'it carries a stock line about what Aegis read', true],
    [/^the reply is empty$/, () => 'it is empty'],
  ],
};
// shortcut: sentences past the first 60 get no number (a reply has about ten); raise it if a reply is ever that long
const MAX_NUMBERED = 60;
const numbered = (at) => (at.length ? ` (sentence${at.length > 1 ? 's' : ''} ${at.length > 1 ? `${at.slice(0, -1).join(', ')} and ` : ''}${at[at.length - 1]})` : '');

// The contract's faults in an answer, one per letter, as shape-check.js takes them: [{ id, detail, reply: true }].
function replyFaults(answer, given) {
  if (typeof answer !== 'string' || answer.trim() === '') return [];
  const { reply, note, checks } = contractChecks(answer, given);
  const said = sentencesOf(reply.text).slice(0, MAX_NUMBERED);
  // a sentence holds a fault when the checks state the same problem of it alone
  let alone = null;
  const holding = (letter, problem) => {
    alone = alone || said.map((s) => replyChecks(s, given));
    return said.map((s, i) => i + 1).filter((n) => alone[n - 1][letter].includes(problem));
  };
  const out = reply.present ? [] : [{ id: 'reply (missing)', detail: `the answer holds no closed asker-reply block; ${BLOCKS}`, reply: true }];
  for (const [letter, problems] of Object.entries(checks)) {
    if (!problems || !problems.length) continue;
    if (letter === 'f') { out.push({ id: 'it-note (f)', detail: note.present ? [...new Set(problems.map((p) => (GUIDE_SAID[0].test(p) ? GUIDE_SAID[1]() : p)))].join('; ') : `${NO_NOTE}; ${BLOCKS}`, reply: true }); continue; }
    const found = new Map();
    for (const problem of problems) {
      const [re, words, inOne] = TEXTS[letter].find(([r]) => r.test(problem)) || [/^/, () => UNNAMED];
      const text = words(re.exec(problem), given.log);
      const at = letter === 'c' ? said.map((s, i) => i + 1).filter((n) => asksOf(said[n - 1]).length) : inOne ? holding(letter, problem) : [];
      found.set(text, [...new Set([...(found.get(text) || []), ...at])].sort((x, y) => x - y));
    }
    out.push({ id: `reply (${letter})`, detail: [...found].map(([text, at]) => `${text}${numbered(at)}`).join('; '), reply: true });
  }
  return out;
}

// ── The turn's record ───────────────────────────────────────────────────────────────────────────
// state: the hook's saved state, or null when it saved none (sends null: its check never ran). sends: 0, 1 or 2; sent: for
// each send, the letters and shape faults it named; left: those of the answer that goes out, by the app's own checks;
// seconds: from the first finished answer to the last, or null when the hook has no record of the last one (unread: the answer
// the session ended on, when the hook did not find it in the stream; the hook may have saved it all the same).
const letterOf = (id) => (/^(?:reply|it-note) \((\w+)\)$/.exec(id) || [id, id])[1];
function sendBackRecord({ state, shapeLeft, reply, checks, unread = null }) {
  const timed = state && (unread === null || squeezed(state.last || '') === squeezed(unread));
  return {
    sends: state ? state.sends : null,
    sent: state ? state.faults.slice(0, state.sends).map((ids) => ids.map(letterOf)) : [],
    left: [...shapeLeft, ...(reply.present ? [] : ['missing']), ...Object.keys(checks).filter((k) => (checks[k] || []).length)],
    seconds: timed ? (state.last_stop_at - state.first_stop_at) / 1000 : null,
  };
}

// ── Where the session's time went (batch 16, task 25) ──────────────────────────────────────────
// Six numbers in seconds that add up to the whole session, or null where one is not known: start, to the first event; tools,
// with at least one call open (calls at the same time count once); deciding, the rest up to the last tool result ahead of
// the first finished answer; writing, from there to that answer; sendBacks, to the last finished answer, whatever ran in
// between; end, to the end of the process. run: what runChild returns; ends: where each answer the hook read ends in stdout;
// unread: the session ended on one the hook did not read, its last text. Only times come out, never a word of the stream.
function sessionSeconds({ stdout, arrivals, duration_ms: total }, ends, unread) {
  if (!arrivals || !arrivals.length || arrivals.at(-1).end !== Buffer.byteLength(stdout)) return null;
  const answers = [], spans = [], open = new Map();
  let at = 0, bytes = 0, part = 0, first = null, result = null, text = null;
  for (const line of stdout.split('\n')) {
    // a line came when the last of its bytes did
    while (arrivals[part].end < bytes + Buffer.byteLength(line)) part += 1;
    const { ms } = arrivals[part];
    const { events, toolCalls, done, lastAssistantText } = parseStream(line);
    if (events && first === null) first = ms;
    if (lastAssistantText !== null) text = ms;
    if (ends.includes(at + line.length)) answers.push(ms);
    if (!answers.length) {
      for (const c of toolCalls) open.set(c.id, ms);
      for (const id of done) { spans.push([open.has(id) ? open.get(id) : ms, ms]); open.delete(id); result = ms; }
    }
    at += line.length + 1;
    bytes += Buffer.byteLength(line) + 1;
  }
  if (unread) answers.push(text);
  if (!answers.length || answers.length !== ends.length + (unread ? 1 : 0) || answers.includes(null)) return null;
  const ready = result === null ? first : result;
  let tools = 0, until = first;
  for (const [from, to] of [...spans, ...[...open.values()].map((ms) => [ms, ready])].sort((a, b) => a[0] - b[0])) {
    tools += Math.max(0, to - Math.max(from, until));
    until = Math.max(until, to);
  }
  const ms = { start: first, tools, deciding: ready - first - tools, writing: answers[0] - ready, sendBacks: answers.at(-1) - answers[0], end: total - answers.at(-1) };
  return Object.values(ms).every((n) => n >= 0) ? Object.fromEntries(Object.entries(ms).map(([k, n]) => [k, n / 1000])) : null;
}

module.exports = { STREAM_FILE, contractChecks, writeInputs, readGiven, callsIn, awaitAnswer, replyFaults, sendBackRecord, sessionSeconds, SAY, checked, couldNot, UNNAMED };
