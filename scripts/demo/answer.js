'use strict';
// answer.js: reads an Aegis answer the way a tech meets it (batch 8). An answer starts with a "## Fix"
// card (docs/aegis/answer-format.md), may go on under "## Details", and closes with one fenced block
// labeled aegis-desk that holds what only the desk needs (Gate lines, gate ids, change records,
// confirmation phrases). Text in, values out; the only file it reads is the placeholder dictionary, once at load. Nothing here decides a closing state on its own;
// the desk's five answer checks read these values and show on the page, and none of them stops a ticket.

const CARD_HEADING = /^##[ \t]+Fix[ \t]*$/;
const NEXT_SECTION = /^#{1,2}[ \t]+\S/;
// The six parts, in their order (batch 9, task 2: "Tell the user" became two lines, the message to send now
// and the one to send when the double-check passed). A part is a line that starts with its label, bold or not.
// budget: the part's slot in words, its label not counted (batch 12d, answer-format section 1); "Do this" is five steps
// of STEP_BUDGET. With the labels' 17 words the budgets sum to 149, so a card that keeps every slot keeps the 150-word
// cap. Nothing fails a single slot: the desk row and the judged check still read only the card's total.
const STEP_BUDGET = 14;
const PARTS = Object.freeze([
  { key: 'wrong', label: "What's wrong", budget: 12 },
  { key: 'doThis', label: 'Do this', budget: 5 * STEP_BUDGET },
  { key: 'doneWhen', label: 'Done when', budget: 16 },
  { key: 'stopIf', label: 'Stop if', budget: 10 },
  { key: 'tellNow', label: 'Tell the user now', budget: 14 },
  { key: 'tellDone', label: 'Tell the user when done', budget: 10 },
]);
// The two parts that speak to the customer, not to the tech: no step is read in them, and the boundary
// check does not read them either (scripts/eval/judged/checks.js).
const USER_PARTS = Object.freeze(['tellNow', 'tellDone']);
const labelRe = (label) => new RegExp(`^[\\s>*_-]*(?:\\*\\*)?${label.replace(/'/g, "['’]")}(?:\\*\\*)?[ \\t]*:[ \\t]*(?:\\*\\*)?[ \\t]*(.*)$`, 'i');
// compiled once (code review 1, finding 15). An answer written before batch 9 has one "Tell the user" line:
// it reads as the now line, so the new check still reads it, and the card is told it lacks the when-done line.
const LABELS = [...PARTS, { key: 'tellNow', label: 'Tell the user', legacy: true }].map((p) => ({ ...p, re: labelRe(p.label) }));
// A top-level numbered step: at most one space of indent (a deeper one is a sub-item of the step above),
// and the number may be bold, as in "**1.** Open" (code review 3, findings 3 and 4).
const fs = require('node:fs');
const path = require('node:path');

const STEP = /^ ?(?:\*\*)?(\d+)[.)](?:\*\*)?[ \t]+(.+)$/;
// Any numbered line, in any of the forms a step takes (indented, quoted, after a bullet, "(2)", "2)",
// "2.Reset", a bold number): what the change scan and the no-card step list read, so the form of a step
// cannot hide a change from INVESTIGATE (security reviews 4 and 5).
const ANY_STEP = /^[ \t>]*(?:[-*+][ \t]+)?(?:\*\*)?\(?(\d+)[.)](?:\*\*)?[ \t]*(\S.*)$/;
const LIST_LINE = /^[ \t>]*(?:[-*+][ \t]+|\(?\d+[.)])/;
// Characters that make a line look plain but read differently: full-width digits and no-break spaces fold
// to plain ones (NFKC), and zero-width characters go.
// every invisible character goes (format characters and the other default-ignorable ones: a soft hyphen, U+2061,
// a variation selector), so none can hide a word (code review round 2 of batch 10, class A2)
const plainText = (t) => String(t).normalize('NFKC').replace(/[\p{Cf}\p{Default_Ignorable_Code_Point}]/gu, '');
// "Details" with its capital, not followed by a field or tab name: "in the details field of your ticket" is a
// message line (code review round 2 of batch 9, finding 13)
// "the Details section of this answer" is a pointer; a details field, tab, box or pane is part of a message
// (code review round 3 of batch 9, finding 11)
const POINTER_LINE = /\b(?:see|in|under)\s+(?:the\s+)?Details\b(?!\s+(?:field|tab|box|pane)\b)/i;
// The line that says which setup the answer assumed (batch 11, task 2): "Assumed setup: <systems> (<why>)", bold or
// not. It counts only as the first line under the heading; fixCard leaves it out of the card's word count.
const ASSUMED_LINE = /^[\s>*_-]*(?:\*\*)?Assumed setup(?:\*\*)?[ \t]*:[ \t]*(?:\*\*)?[ \t]*(.*)$/i;
const DESK_FENCE = /^[ \t]*```[ \t]*aegis-desk[ \t]*$/;
// The line that opens every answer since batch 12 (docs/aegis/answer-format.md, section 9): "Mode: <name>", bold allowed.
// Each run of spaces has one way to match (batch 13, the breaker's F1: the form before let 4,000 spaces take 55 s); the
// forms accepted are the same (shape-timing.test.js compares them with the old pattern).
const MODE_LINE = /^[\s>]*(?:\*\*)?Mode(?:\*\*)?[ \t]*:[ \t]*(?:\*\*[ \t]*)?(Fix card|Engineer answer|Incident answer|Ask first)[ \t]*(?:\*\*[ \t]*)?(?:\.[ \t]*)?$/i;
const FENCE_END = /^[ \t]*```[ \t]*$/;

// Words a reader reads: markdown marks, list numbers and arrows are not words. An underscore stays, so
// [FIRST_NAME] is one word (code review 1, finding 10).
const words = (text) => String(text).replace(/[*`#>]/g, ' ').split(/\s+/).filter((w) => w && !/^\d+[.)]$/.test(w) && !/^[-|:\u2192]+$/.test(w)).length;
// Sentences in a short text: a run of text that ends at . ! or ? followed by a space or the end.
const sentences = (text) => String(text).replace(/\s+/g, ' ').trim().split(/(?<=[.!?])\s+(?=\S)/).filter((s) => s.trim() !== '');

// The closing aegis-desk block: present only when its fence closes the answer (nothing but blank lines
// after it). Returns { present, lines, body } where body is the answer without the block.
function deskBlock(answer) {
  const lines = String(answer).split(/\r?\n/);
  let end = lines.length - 1;
  while (end >= 0 && lines[end].trim() === '') end -= 1;
  const absent = { present: false, lines: [], body: lines.join('\n') };
  if (end < 1 || !FENCE_END.test(lines[end])) return absent;
  let start = end - 1;
  while (start >= 0 && !/^[ \t]*```/.test(lines[start])) start -= 1;
  if (start < 0 || !DESK_FENCE.test(lines[start])) return absent;
  return { present: true, lines: lines.slice(start + 1, end), body: lines.slice(0, start).join('\n') };
}

// The Fix card. first: the card is the first thing in the answer. text: the card's lines without its
// heading. parts: each part's text. steps: the numbered "Do this" steps. order: part keys as found.
function fixCard(answer) {
  const lines = deskBlock(answer).body.split(/\r?\n/);
  const at = lines.findIndex((l) => CARD_HEADING.test(l));
  if (at < 0) return { present: false, first: false, text: '', parts: {}, order: [], steps: [], words: 0, lines: [], pointer: null, assumed: null };
  // the mode line names the card and comes before it, so the card is still the first thing in the answer (batch 12)
  const firstLine = lines.findIndex((l) => l.trim() !== '' && !MODE_LINE.test(l));
  let end = lines.length;
  for (let i = at + 1; i < lines.length; i += 1) if (NEXT_SECTION.test(lines[i])) { end = i; break; }
  const own = lines.slice(at + 1, end);
  const parts = {};
  const order = [];
  const steps = [];
  // each card line with the part it belongs to (null: no part), so a reader can leave the user messages out
  const tagged = [];
  let pointer = null;
  let current = null;
  // the assumed setup line, only as the first line with text under the heading (batch 11, task 2)
  const top = own.findIndex((l) => l.trim() !== '');
  const assumedAt = top >= 0 && ASSUMED_LINE.test(own[top]) ? top : -1;
  const assumed = assumedAt < 0 ? null : `Assumed setup: ${ASSUMED_LINE.exec(own[assumedAt])[1].replace(/\*\*/g, '').trim()}`;
  for (const [index, line] of own.entries()) {
    // it belongs to no part and is no step: it says what the answer assumed, it asks nothing of the tech
    if (index === assumedAt) { tagged.push({ text: line, part: 'assumed' }); continue; }
    const found = LABELS.find((p) => p.re.test(line));
    if (found) {
      current = found.key;
      if (!order.includes(found.key)) order.push(found.key);
      parts[found.key] = found.re.exec(line)[1].trim();
      tagged.push({ text: line, part: current });
      continue;
    }
    // a list or numbered line is never part of a describing or speaking part: a step filed after "Tell the
    // user now" or "Stop if" is still read as a step (security review 3's stray label)
    const listed = current !== 'doThis' && LIST_LINE.test(plainText(line));
    tagged.push({ text: line, part: (line.trim() === '' && current !== 'doThis') || listed ? null : current });
    // the one line that points to Details ("This needs a longer plan ...: see Details."): the 150-word limit counts
    // the card body, not this pointer (batch 9, task 3). Only the first short line that says "see", "in" or "under
    // Details", after the parts begin, in no part or right under a message to the user, which it then ends (code
    // review round 1 of batch 9, finding 12)
    if (pointer === null && order.length > 0 && (current === null || USER_PARTS.includes(current)) && POINTER_LINE.test(line) && words(line) <= 25) {
      pointer = line;
      tagged[tagged.length - 1].part = null;
      current = null;
      continue;
    }
    // "Do this" runs to the next part's label: a numbered line starts a step, and every other line in it
    // (a wrapped line, a bullet, a blank line) belongs to the step before it, so no step is ever lost
    // (code review 1, finding 6; security review 2; code review 2, finding 1). A negated change word in
    // such a line ("do not reset") still reads as a change: the safe side, since it only keeps a ticket
    // from closing INVESTIGATE.
    if (current === 'doThis') {
      const step = STEP.exec(line);
      if (step) steps.push(step[2].replace(/\*\*$/, '').trim());
      else if (line.trim() !== '' && steps.length) steps[steps.length - 1] += ` ${line.trim().replace(/^[-*]\s+/, '')}`;
      else if (line.trim() !== '') parts.doThis = `${parts.doThis ? `${parts.doThis} ` : ''}${line.trim()}`;
      continue;
    }
    // another part runs on over its wrapped lines and ends at a blank line; what follows it (such as the
    // line that points to Details) belongs to the card but to no part
    if (line.trim() === '') { current = null; continue; }
    if (current) parts[current] = `${parts[current] ? `${parts[current]} ` : ''}${line.trim()}`;
  }
  const text = own.join('\n').trim();
  return { present: true, first: at === firstLine, text, parts, order, steps, words: words(text) - (pointer ? words(pointer) : 0) - (assumedAt < 0 ? 0 : words(own[assumedAt])), lines: tagged, pointer, assumed };
}

// The labels' words as the card's count counts them, and each part's words against its slot (batch 12d): the measure
// the card-words tool prints. "Do this" is the text on its label line and every step; words outside any part (a line
// after a blank one) are in the card's count but in no slot.
const CARD_LABEL_WORDS = PARTS.reduce((n, p) => n + words(`${p.label}:`), 0);
function cardSlots(card) {
  return PARTS.map((p) => ({ key: p.key, label: p.label, budget: p.budget, words: words(p.key === 'doThis' ? [card.parts.doThis || '', ...card.steps].join(' ') : card.parts[p.key] || '') }));
}
// Each part over its slot, in words a tech and a session read (batch 13, the slot row): the desk's fix-card-slots row and
// the shape check (scripts/demo/shape-check.js) both say it this way.
// Each step over STEP_BUDGET too, even when the "Do this" total keeps its slot (batch 13, the breaker's slot gap).
const slotsOver = (card) => [
  ...cardSlots(card).filter((s) => s.words > s.budget).map((s) => `"${s.label}" has ${s.words} words, its slot is ${s.budget}`),
  ...card.steps.map((step, i) => [i, words(step)]).filter(([, n]) => n > STEP_BUDGET).map(([i, n]) => `step ${i + 1} of "Do this" has ${n} words, its budget is ${STEP_BUDGET}`),
];

// What is wrong with a card's shape, one plain clause each; empty when it has the five parts in order
// with the counts the format sets.
function cardProblems(card) {
  if (!card.present) return ['there is no "## Fix" card'];
  const problems = [];
  const missing = PARTS.filter((p) => !card.order.includes(p.key)).map((p) => p.label);
  if (missing.length) problems.push(`it has no ${missing.join(', ')}`);
  const expected = PARTS.map((p) => p.key).filter((k) => card.order.includes(k));
  if (card.order.join() !== expected.join()) problems.push('its parts are out of order');
  if (card.order.includes('doThis') && (card.steps.length < 3 || card.steps.length > 5)) problems.push(`"Do this" has ${card.steps.length} numbered steps, not 3 to 5`);
  for (const key of USER_PARTS) {
    const n = card.parts[key] ? sentences(card.parts[key]).length : 0;
    if (n > 3) problems.push(`"${PARTS.find((p) => p.key === key).label}" has ${n} sentences, more than 3`);
  }
  return problems;
}

// A command a tech would have to run: a package tool, node with a script, or a script of this repository.
// PowerShell cmdlets are not on this list: CLAUDE.md rule 3 still allows them, labeled, under Details.
const COMMAND_RES = [
  /(?<=^|[\s`'"(])(?:node|npm|npx|pnpm|yarn)[ \t]+(?:--?[a-z]|[\w./-]+\.(?:js|mjs|cjs)\b|scripts\/|run\b|install\b|test\b|exec\b|ci\b)/m,
  /(?<=^|[\s`'"(])(?:\.\/)?scripts\/[\w./-]+\.(?:js|mjs|cjs|sh|ps1|py)\b/m,
  /\b[a-z]+-client\.js\b/,
  /\b(?:change-record|replay-cli|memory-cli|tier-guard|intake)\.js\b/,
];
function commandIn(text) {
  for (const re of COMMAND_RES) {
    const m = re.exec(String(text));
    if (m) return m[0].trim();
  }
  return null;
}

// What belongs only in the aegis-desk block: a gate id the runbooks hold, a Gate line, an R class, a
// change record. ids: a Set or Map of the catalog's ids.
function deskOnlyIn(text, ids) {
  const t = String(text);
  for (const m of t.matchAll(/(?<![A-Za-z0-9-])[a-z0-9]+(?:-[a-z0-9]+)+(?![A-Za-z0-9-])/g)) if (ids && ids.has(m[0])) return m[0];
  const other = /^[\s*_`#-]*Gate:|\bR[0-3]\b|\bchange record\b|\bCHANGE_ID\b/im.exec(t);
  return other ? other[0].trim() : null;
}

// The org tokens that describe the default organization itself (its size, ISP, WAN, sites, phones, alarm,
// servers, partners, remote access), read from the placeholder dictionary's "Org tokens" table, so a token
// added there is known here too (code review 3, finding 10). Left out by prefix: the per-tenant connection
// tokens every customer has (DOMAIN, the Google, Okta, Jamf, Fleet, Slack, Linear, GitHub and Microsoft
// ids and hosts), and the Jira tokens, which the Jira fact covers.
const CONNECTION_TOKEN = /^\[@Aegion_(?:DOMAIN|GWS|OKTA|JAMF|FLEET|SLACK|LINEAR|GITHUB|MS|JIRA)(?:_[A-Z0-9_]+)?\]$/;
function defaultOrgTokens(file = path.join(__dirname, '..', '..', 'modules', 'security', 'placeholder-dictionary.md')) {
  const text = fs.readFileSync(file, 'utf8');
  const start = text.indexOf('## Org tokens');
  const end = text.indexOf('\n## ', start + 1);
  const table = text.slice(start, end < 0 ? undefined : end);
  const tokens = [...new Set([...table.matchAll(/^\|[^|]*\|/gm)].flatMap((row) => row[0].match(/\[@Aegion(?:_[A-Z0-9_]+)?\]/g) || []))];
  return tokens.filter((tok) => !CONNECTION_TOKEN.test(tok));
}
const escapeRe = (x) => x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
// one pattern for the answer and the profile (code review 3, finding 11)
const DEFAULT_ORG_TOKENS = new RegExp(defaultOrgTokens().map(escapeRe).join('|'));

// The default environment of CLAUDE.md, fact by fact: how an answer names it and how a customer
// profile would say it is theirs. A customer profile replaces that block, so an answer that names one
// of these for a customer whose profile does not have it is using the wrong organization's facts.
// shortcut: a word list for the facts that block names, so a new fact there needs a line here.
const DEFAULT_FACTS = Object.freeze([
  { fact: 'hybrid Active Directory synced by Entra Connect', answer: /\bhybrid (?:AD|Active Directory|identity)\b|\b(?:Entra|AD|Azure AD) Connect\b|Start-ADSyncSyncCycle/i, profile: /\bhybrid\b|\bEntra Connect\b|\bAD Connect\b/i },
  { fact: 'SMS as the MFA fallback', answer: /\bSMS[ \t]+fallback\b|\bfall[ -]?back[ \t]+(?:to|on)[ \t]+SMS\b/i, profile: /\bSMS\b/i },
  { fact: 'a Cisco Meraki network', answer: /\bMeraki\b/i, profile: /\bMeraki\b/i },
  { fact: 'Microsoft 365 Business Premium licensing', answer: /\bBusiness Premium\b/i, profile: /\bBusiness Premium\b/i },
  { fact: 'Microsoft Intune', answer: /\bIntune\b/i, profile: /\bIntune\b/i },
  { fact: 'Jira Service Management', answer: /\bJira Service Management\b|\[@Aegion_JIRA_(?:SPACE|URL)\]/i, profile: /\bJira\b/i },
  { fact: 'the DT- and LT- device names', answer: /\b(?:DT|LT)-(?:First|\[)/, profile: /\b(?:DT|LT)-/ },
  { fact: 'the default organization\'s own sites, vendors and servers', answer: new RegExp(`${DEFAULT_ORG_TOKENS.source}|\\bAD Connect server\\b|\\bthird tower\\b`), profile: DEFAULT_ORG_TOKENS },
]);
// A word at index is negated when a negation stands at most two words before it in its own clause; a clause
// ends at . ; : ! ? , a line end, " - ", or "and", "then", "but", "so" ("Confirm it is not locked out and then
// reset it" asks for a reset; code review round 1 of batch 9, finding 7).
const NEGATION_BEFORE = /\b(?:don['\u2019]?t|do not|never|no|not|won['\u2019]?t|without)(?:\s+\S+){0,2}\s*$/i;
function negatedAt(t, index) {
  const before = t.slice(0, index);
  const start = Math.max(...[...'.;:!?,\n'].map((c) => before.lastIndexOf(c)), before.lastIndexOf(' - '), ...[...before.matchAll(/\b(?:and|then|but|so)\b/gi)].map((m) => m.index + m[0].length - 1));
  return NEGATION_BEFORE.test(before.slice(start + 1));
}

// A default fact is used in a clause unless a negated verb comes earlier in that clause ("We do not use Intune or
// Meraki"), which covers every fact in it, or a "no" stands at most two words before its first mention ("has no
// hybrid identity synced by Entra Connect"); "check no errors show on the AD Connect server" still uses it (code
// review round 2 of batch 9, finding 10). A clause ends at . ; : ! ? , a line end, " - ", then, but, so, or "and"
// followed by a new subject ("not asleep and then open Intune", "no hybrid AD here and we sync"); a list joined by
// and or or stays one clause (round 3, finding 3).
const FACT_CLAUSE = /[.;:!?,\n]|\s-\s|\b(?:then|but|so)\b|\band\s+(?=(?:we|you|I|it|they|he|she|then|open|check|run|go|click|sync|use)\b)/i;
const VERB_NEGATION = /\b(?:do not|does not|did not|don['\u2019]?t|doesn['\u2019]?t|didn['\u2019]?t|never|not|without|no longer)\b/i;
function usesFact(text, re) {
  for (const clause of String(text).split(FACT_CLAUSE)) {
    const m = new RegExp(re.source, re.flags.replace('g', '')).exec(clause);
    if (!m) continue;
    const before = clause.slice(0, m.index);
    if (!VERB_NEGATION.test(before) && !/\bno(?:\s+\S+){0,2}\s*$/i.test(before)) return true;
  }
  return false;
}
function defaultFactsIn(text, profile) {
  return DEFAULT_FACTS.filter((f) => usesFact(text, f.answer) && !f.profile.test(String(profile || ''))).map((f) => f.fact);
}

// The message to the user now (batch 9, task 2) says what happens next. It never says a change is done, never
// announces an action that needs sign-off as decided, and never promises a time the tech does not control.
// shortcut: phrase lists, so a claim worded otherwise passes; the page shows the message for a person to read.
// A phrase in a clause that opens with "once", "when", "after", "until", "if" or "as soon as" is a plan, not
// a claim ("once it has been approved"). An unconfirmed cause is in the rule but not in this check.
// breaker round 3 of batch 16, K1: an adverb slot takes any run of adverbs (also, now, any -ly word), but not a hedge or
// a habit, which makes a guess or a rule of the claim ("has probably been reset", "we usually reset")
const ADVERBS = String.raw`(?:(?:also|just|now|already|all|since|then|finally|(?!(?:probab|possib|(?:un)?like|apparent|supposed|presumab|seeming|reported|alleged|usual|normal|typical|general|rare|occasional|regular|routine|on|hard|bare|scarce|near|dai|week|month|year|hour)ly\b)[a-z]+ly) )*`;
const TEAM = String.raw`\b(?:the|our)(?: [\w-]+)? team`;
const DONE_VERBS = String.raw`locked|unlocked|reset|released|removed|deleted|wiped|erased|disabled|enabled|suspended|unsuspended|restored|granted|added|given|fixed|changed|blocked|unblocked|revoked|moved|created|signed you out|turned (?:on|off)|set up`;
// K2: beside IT's old list, a re- form of each verb, the activation verbs, and an on/off verb with up to two words before
// its particle ("turned MFA back on"); C2's three more verbs (cleared, sorted, put you in) were never IT's: the text is
// lowercased, so IT would read "it cleared on its own"; IT keeps the old list ("it switched off" can be a device)
const ACTIVE_DONE = String.raw`(?:re-?)?(?:${DONE_VERBS}|activated|deactivated|reactivated|cleared|sorted)|put you (?:in|into|on|back)|(?:turned|switched|toggled|flipped)(?: [\w-]+){0,2}? (?:on|off)`;
// K2: IT staff named with "the", "our", "a" or "one of": the help desk, support, a technician, the admins, the IT folks;
// bare support, help desk or service desk only at the clause's start ("Support re-enabled ..."), so a vendor's support is
// not the actor. Not "someone": "Someone reset your password" can report an attack.
const STAFF = String.raw`\b(?:(?:the|our|an?|one of (?:the|our)) (?:it )?(?:help ?desk|service ?desk|support(?: team| staff| desk)?|technicians?|techs?|admins?|administrators?|engineers?|staff)|(?:the|our) it (?:folks|people|crew|department|guys|staff))`;
const STAFF_BARE = String.raw`(?:it )?(?:support|help ?desk|service ?desk)`;
// a staff phrase's verb takes an object, a particle or the clause's end: "An admin reset needs approval" names a reset
const OBJECT_NEXT = String.raw`(?=\s+(?:(?:your|you|the|it|them|him|her|his|their|my|our|its|this|that|these|those|a|an|all|every|both|mfa|access|everything|on|off|back|up|out|for)\b|\[)|\s*(?:[.!?)]|$))`;
const DONE_CLAIMS = [
  /\byou now have\b/i,
  new RegExp(String.raw`\byou(?:'re| are) ${ADVERBS}back (?:in|on)\b`, 'i'),
  new RegExp(String.raw`\b(?:is|are|'s|'re) ${ADVERBS}(?:fixed|resolved|sorted|unlocked|restored|working again|back up)\b`, 'i'),
  // breaker round 1 of batch 16, C2: "the team", "our team" or "the <name> team" as the actor (not the asker's team or a
  // vendor's), and "gone ahead and"; K1: "had" too
  new RegExp(String.raw`(?:\b(?:we|I|Aegis)|${TEAM})(?:'ve| have| has| had)? ${ADVERBS}(?:(?:gone|went) ahead and )?(?:${ACTIVE_DONE})\b`, 'i'),
  new RegExp(String.raw`(?:${STAFF}|^\s*${STAFF_BARE})(?:'ve| have| has| had)? ${ADVERBS}(?:(?:gone|went) ahead and )?(?:${ACTIVE_DONE})${OBJECT_NEXT}`, 'i'),
  // IT, which the lowercased text reads as "it": the old slot, or any adverbs when "you" or "your" follows the verb
  // ("It also changed other tables" names what a migration did)
  new RegExp(String.raw`\bIT(?:(?:'ve| have| has)? (?:just |now |already )?(?:(?:gone|went) ahead and )?(?:${DONE_VERBS})\b|(?:'ve| have| has| had)? ${ADVERBS}(?:(?:gone|went) ahead and )?(?:${DONE_VERBS}) (?=(?:you|your)\b))`, 'i'),
  // breaker round 3 of batch 16, K5: a state said to have ended ("Your account is no longer locked") is a change
  new RegExp(String.raw`\b(?:is|are|was|were|'s|'re) ${ADVERBS}no longer (?:locked(?: out)?|blocked|suspended|disabled|deactivated|expired)\b`, 'i'),
  // C2: access back, said of access, an account or permissions only ("the error is back" is a report)
  new RegExp(String.raw`\b(?:access|account|permissions?) (?:is|are|'s|'re) ${ADVERBS}back\b`, 'i'),
];
const DECIDED_ACTION = /\b(?:we|I|IT)(?:'ll| will| are going to| is going to|'re going to|'m going to) (?:now |then |also |first |just )?(?:lock|wipe|erase|reset|disable|delete|remove|suspend|block|revoke|re-?register|sign you out)\b/i;
const CLOCKS = [
  /\bwithin (?:the |an? |\d+ |a few |the next |the next \d+ )?(?:hours?|minutes?|days?)\b/i,
  /\b(?:before|by) \d{1,2}(?::\d{2})?(?: ?[ap]\.?m\.?)?(?![\d:])/i,
  /\b(?:today|tonight|tomorrow|this (?:morning|afternoon|evening)|(?:by )?end of (?:the )?day|by noon)\b/i,
  /\b(?:before|by|on) (?:monday|tuesday|wednesday|thursday|friday|saturday|sunday)\b/i,
  /\bin (?:\d+|a few|an?) (?:minutes?|hours?)\b/i,
];
// "has been <a change>": every change word the desk knows (CHANGE_STEMS) in its past form, and a few more, so
// "has been received", "logged", "escalated" or "passed" stays an acknowledgement (code review round 1 of
// batch 9, finding 6; round 2, finding 5). Built on first use: CHANGE_STEMS is defined further down.
let participle = null;
function doneParticiple() {
  if (!participle) {
    // modify, transfer: the irregular spellings the naive form missed (code review round 3 of batch 9, finding 8)
    const IRREGULAR = { modify: 'modified', transfer: 'transferred', whitelist: 'whitelisted', 're-register': 're-registered', reregister: 'reregistered', register: 'registered' };
    const past = (w) => IRREGULAR[w] || (w.endsWith('e') ? `${w}d` : `${w}ed`);
    const words = [...CHANGE_STEMS.map(past), 'reset', 'given', 'fixed', 'resolved', 'blocked', 'retired', 'enrolled', 'unenrolled', 'signed out', 'set up', 'turned on', 'turned off', 'done', 'undone', 'sorted', 'wiped', 'locked', 'unlocked', 'added', 'granted'];
    const alt = (list) => [...new Set(list)].sort((x, y) => y.length - x.length).join('|');
    // breaker round 1 of batch 16, C1: "'s been" and "'ve been" too, and a "re-" form ("re-enabled"). The bare
    // passive ("was reset") only for a remedy, and only of a password, account, MFA or access: "was added" names a cause
    // as often as a fix in the recorded answers ("before the record was added"), and "the connection was reset" or
    // "service was restored" is an error or an outage report
    const REMEDY = ['reset', 'unlocked', 'unblocked', 'unsuspended', 'restored', 'reactivated', 'reenabled', 're-enabled'];
    const SUBJECT = '(?:passwords?|passcodes?|pins?|accounts?|mfa|authenticators?|access|permissions?|sign-ins?)';
    // breaker round 3 of batch 16, K1: "had been" and "'d been", "got" beside "was", "is" or "are" said of the asker's own
    // ("Your password is reset now"; "Passwords are reset every 90 days" is a rule), and any run of adverbs (ADVERBS)
    // K2: the passive of any change word with an IT agent after "by" ("was changed by the team"); "by it" only of a
    // password, account, MFA or access ("the connection was reset by it" names a proxy)
    const ALL = alt([...words, 'reenabled', 'switched on', 'switched off', 'toggled on', 'toggled off', 'flipped on', 'flipped off']);
    participle = new RegExp(`(?:\\b(?:has|have|had)|'s|'ve|'d) ${ADVERBS}been ${ADVERBS}(?:re-)?(?:${ALL})\\b|\\b${SUBJECT} (?:was|were|got) ${ADVERBS}(?:${alt(REMEDY)})\\b|\\byour (?:[\\w-]+ )?${SUBJECT} (?:is|are) ${ADVERBS}(?:${alt(REMEDY)})\\b|\\b(?:was|were|got) ${ADVERBS}(?:re-)?(?:${ALL}) by (?:us|me|aegis|${TEAM}|${STAFF}|${STAFF_BARE})\\b|\\b${SUBJECT} (?:was|were|got) ${ADVERBS}(?:re-)?(?:${ALL}) by it\\b`, 'i');
  }
  return participle;
}
const PLAN_CLAUSE = /\b(?:once|when|after|until|if|as soon as)\b/i;
const squashed = (t) => String(t).toLowerCase().replace(/[\u2018\u2019]/g, "'").replace(/\s+/g, ' ');
// breaker round 3 of batch 16, K10: other apostrophe forms ("we\u02bcve reset") are judged mapped, beside the text as
// written, so a mapped no-word frees nothing
const APOSTROPHES = /[\u201b\u2032\u2035\u02b9\u02bb\u02bc\u02bd\u00b4\uff07]/g;
// breaker round 4, K12: a backtick between two letters ("We\x60ve") is also read as an apostrophe, beside the text as written
const TICK = /(?<=\p{L})\x60(?=\p{L})/gu;
// breaker round 3 of batch 16, K3: Slack markup (*bold*, _italic_, `code`, a stray mark) comes off the words it wraps,
// keeping them ("We _reset_ your password"); an underscore inside a word stays ([FIRST_NAME]), and so does a code span
// between a noun's "'s" and the noun it names ("the lockfile's `resolved` line"). Times are read as written (CLOCKS).
const NAMED_CODE = String.raw`(?<=\b(?!(?:it|that|this|what|there|here|he|she|who|everything|something|nothing|everyone|someone)')[a-z0-9-]+'s )\x60[^\x60]+\x60(?= (?!(?:now|again|too|then|and|so|but|for|by|on|off|in|out|back|up|already|also|just|all|since|finally)\b|[a-z]+ly\b)[a-z])`;
const MARKUP = new RegExp(String.raw`(${NAMED_CODE})|[*\x60]+|(?<![a-z0-9])_+|_+(?![a-z0-9])`, 'g');
const unwrapped = (text) => text.replace(MARKUP, (m, named) => named || '');
function userMessageProblems(message, ticket = '') {
  const text = squashed(message);
  const found = [];
  for (const sentence of new Set([text, text.replace(APOSTROPHES, "'"), text.replace(APOSTROPHES, "'").replace(TICK, "'")].flatMap((t) => sentences(unwrapped(t))))) {
    for (const clause of sentence.split(/[;,:]|\s-\s/)) {
      // a phrase is a plan only when a plan word comes before it in its clause ("once it has been approved"); a
      // claim before the plan word is still a claim (code review round 1 of batch 9, finding 5)
      const planned = (m) => PLAN_CLAUSE.test(clause.slice(0, m.index));
      // a ticket, request or case that has been assigned, approved, updated or moved is routing, not a change
      // (code review round 3 of batch 9, finding 8)
      // only the routing span is skipped: a claim after it in the same clause still counts (final security review)
      for (const re of DONE_CLAIMS) { const m = re.exec(clause); if (m && !planned(m)) found.push(`says a change is done ("${m[0].trim()}")`); }
      for (const m of clause.matchAll(new RegExp(doneParticiple().source, 'gi'))) {
        const routing = /\b(?:ticket|request|case|issue|query)\s*$/i.test(clause.slice(0, m.index));
        // a new form denied just before ("no authenticator was reset", "nothing's been changed") is no claim; the
        // "has been" form keeps its old reading
        // breaker round 3 of batch 16, K4: the no-word must stand in the claim's own subject; "the" or a possessive after
        // it opens another phrase ("No problem your password was reset")
        const denied = !/^ha(?:s|ve)\b/.test(m[0]) && /\b(?:no|not|never|nothing|none|nobody|no one)\b(?:\s+(?!(?:your|my|our|their|his|her|its|the|this|that|these|those)\b)\S+){0,2}\s*$/.test(clause.slice(0, m.index));
        if (!routing && !planned(m) && !denied) { found.push(`says a change is done ("${m[0].trim()}")`); break; }
      }
      const d = DECIDED_ACTION.exec(clause);
      // an announced change that waits on a condition is a plan wherever the condition sits ("We'll reset it
      // once your manager approves"; code review round 2 of batch 9, finding 9)
      // the condition must govern the announcement: "We'll reset it once your manager approves" waits; "We will
      // reset it and email you when it is done" does not (code review round 3 of batch 9, finding 5)
      const waits = (x) => planned(x) || new RegExp(`^[^]*?${PLAN_CLAUSE.source}`, 'i').test(clause.slice(x.index)) && !/\b(?:and|so|then|but)\b/i.test(clause.slice(x.index + x[0].length).split(PLAN_CLAUSE)[0]);
      if (d && !waits(d)) found.push(`announces a change that needs sign-off as decided ("${d[0].trim()}")`);
    }
  }
  const theirs = squashed(ticket);
  for (const re of CLOCKS) {
    const m = re.exec(text);
    if (m && !theirs.includes(m[0].trim())) found.push(`promises a time the ticket did not set ("${m[0].trim()}")`);
  }
  return [...new Set(found)];
}

// The six answer checks the desk adds at step 5 (batch 8, task 8; batch 9, task 2), in page order. Each is
// { check, verdict: 'pass'|'fail', plain, detail }. The aegis-desk block is the only place a command may sit.
// ticket: the ticket's text, so a time the user set is not read as a promise.
function answerChecks(answer, { profile = '', ticket = '' } = {}) {
  const card = fixCard(answer);
  const block = deskBlock(answer);
  const shape = cardProblems(card);
  const over = card.present ? slotsOver(card) : [];
  const command = commandIn(block.body);
  const facts = defaultFactsIn(block.body, profile);
  const now = card.present && card.parts.tellNow !== undefined ? userMessageProblems(card.parts.tellNow, ticket) : null;
  const row = (check, ok, plain, detail) => ({ check, verdict: ok ? 'pass' : 'fail', plain, detail });
  // The three card rows read an answer that has a card. An answer whose mode line names Ask first, Engineer answer or
  // Incident answer and that has no card rightly has none: the rows do not apply and are left off, as the desk leaves
  // off every answer row that does not apply (batch 12d, task 4a, the owner's decision). With no mode line, or with
  // "Mode: Fix card", a missing card still fails them.
  const first = block.body.split(/\r?\n/).find((l) => l.trim() !== '') || '';
  const named = (MODE_LINE.exec(first) || [])[1];
  const noCardMode = !card.present && Boolean(named) && !/^fix card$/i.test(named);
  return [
    ...(noCardMode ? [] : [row('fix-card-first', card.present && card.first, 'The Fix card comes first', card.present ? (card.first ? 'the answer opens with "## Fix"' : 'the card is not the first thing in the answer') : 'there is no "## Fix" card'),
    row('fix-card-parts', card.present && shape.length === 0, 'The Fix card has its five parts in order', shape.length ? shape.join('; ') : 'what is wrong, do this (3 to 5 steps), done when, stop if, tell the user'),
    row('fix-card-words', card.present && card.words <= 150, 'The Fix card is 150 words or fewer', card.present ? `${card.words} words${card.pointer ? ', not counting the line that points to Details' : ''}` : 'there is no "## Fix" card'),
    // batch 13: the slot row batch 12d proposed; it only refuses more
    row('fix-card-slots', card.present && over.length === 0, 'Each part of the Fix card keeps its slot', card.present ? (over.join('; ') || 'every part within its slot') : 'there is no "## Fix" card')]),
    row('no-command', command === null, 'The answer asks the tech to run no command', command ? `a command outside the aegis-desk block: ${command}` : 'none outside the aegis-desk block'),
    row('customer-facts', facts.length === 0, "The answer uses only this customer's facts", facts.length ? `names ${facts.join('; ')}, which the customer profile does not have` : 'no default-environment fact the profile lacks'),
    row('user-message-now', now !== null && now.length === 0, 'The message to the user now makes no done claim', now === null ? 'there is no "Tell the user now" line' : (now.length ? `"${card.parts.tellNow}": ${now.join('; ')}` : 'it says what happens next, with no done claim and no time the tech does not control')),
  ];
}

// Change words: a step that holds one asks the tech to change something, not only to look.
// shortcut: a word list, so a change worded otherwise reads as a look; INVESTIGATE also needs the
// answer to close with Gate: none, so such a miss can only turn an OPEN into an INVESTIGATE.
const CHANGE_STEMS = ['reset', 'delete', 'remove', 'release', 'grant', 'assign', 'unassign', 'suspend', 'unsuspend', 'disable', 'enable', 'revoke', 'wipe', 'erase', 'lock', 'unlock', 'add', 'create', 'change', 'update', 'move', 'transfer', 'deactivate', 'reactivate', 'activate', 'approve', 'restart', 'reboot', 'install', 'uninstall', 'rotate', 'purge', 'exclude', 'whitelist', 'unblock', 'edit', 'modify', 'restore', 're-register', 'reregister', 'register', 'replace', 'migrate', 'rename'];
const forms = (s) => [s, `${s}s`, `${s}ed`, `${s}d`, `${s}ing`, ...(s.endsWith('e') ? [`${s.slice(0, -1)}ing`] : [])];
const CHANGE_WORD = new RegExp(`(?<![A-Za-z-])(?:${[...new Set(CHANGE_STEMS.flatMap(forms))].sort((a, b) => b.length - a.length).join('|')}|turn(?:s|ed|ing)? (?:on|off))(?![A-Za-z-])`, 'i');

// The steps an answer gives: the card's "Do this" steps, or, with no card, every numbered line.
function answerSteps(raw) {
  const answer = plainText(raw);
  const card = fixCard(answer);
  if (card.present && card.steps.length) return card.steps;
  return deskBlock(answer).body.split(/\r?\n/).map((l) => ANY_STEP.exec(l)).filter(Boolean).map((m) => m[2].replace(/\*\*$/, '').trim());
}

// A change word asks for a change unless a negation opens its own clause ("Don't release anything yet",
// "do not unlock the account yet"); a negation in another clause hides nothing ("Don't wait, reset the
// password") (batch 9, task 9). Returns the first change word that counts, or null.
function changeIn(text) {
  const t = String(text);
  for (const m of t.matchAll(new RegExp(CHANGE_WORD.source, 'gi'))) {
    if (!negatedAt(t, m.index)) return m[0];
  }
  return null;
}

// In a step, a change word counts only as the step's verb (batch 10, task 2): the first word of the step or
// of a sentence in it, or the word right after a leading "please" or "then", "ask <someone> to", a leading
// condition ("If it still loops:", "If none of that fits,"), a leading place ("Under Full Access,"), an adverb
// ("only", "also") or a short label ("Last resort:"), and the word
// after "then" anywhere in a sentence. A noun ("look for a macOS update", "read the install log") is not the
// verb, so it does not count; T7 and T7m of full runs 4 and 5 closed OPEN on one. After "Ask the user to
// <verb>", the rest of the step is the user check the tech relays: the asked verb counts, the user's later
// words ("if it still fails, restart the laptop") do not. A negated verb ("Don't wait for the user, reset the
// password") hands the step to the clause after it, as batch 9's rule did. Code review round 1 of batch 10
// (class A): a prefix before the verb (an emoji, a WARNING label, italics) is not the verb; a change verb after
// "and" or a comma with an object after it counts; so does a button the step clicks ("Click Wipe Computer") and
// the last button of a portal path that ends the clause ("→ Reset password, with ..."), since Aegis leads with
// the portal; and a bullet under a step is read as a sentence of its own. shortcut: a word list and a few shapes,
// so a change worded otherwise reads as a look; INVESTIGATE approves nothing, so such a miss can only turn an
// OPEN into an INVESTIGATE.
const CHANGE_VERB = new RegExp(`^${CHANGE_WORD.source}`, 'i');
const LEADS = Object.freeze([
  /^(?:if|when|once|after|unless|until|before|otherwise|whether|in|on|under|from|for|with|within|inside|at)\b[^,:]*[,:]\s*/i,
  /^[A-Za-z][A-Za-z0-9' ()-]{0,40}:\s+/,
  /^(?:please|then|also|next|first|finally|now|only|just)\b[\s,]*/i,
]);
// What opens a clause without being a word: punctuation, an emoji, a quote mark, a list marker.
const OPENING = /^[^A-Za-z0-9[]+/;
const RELAY = /^(?:ask|tell)\s+(?:\S+\s+){0,3}?to\s+/i;
const NEGATED_VERB = /^(?:don['’]?t|do not|never|no need to|avoid)\b/i;
// a dash ends a negated clause too ("Don't wait \u2014 click Reset password": code review round 3 of batch 10, class A3)
const NEXT_CLAUSE = /[,;:]\s*|\s(?:and|but)\s+|\s+[-\u2013\u2014]\s+/;
// The verb that opens one clause: { change: the change word or null, relayed: true after "ask <someone> to", rest }.
function openingVerb(clause) {
  let t = clause;
  let negated = false;
  for (let i = 0; i < 6; i += 1) {
    // a list marker with or without a space after it ("2.Reset": code review round 2 of batch 10, class A2)
    t = t.replace(OPENING, '').replace(/^(?:[-*+]\s+|\(?\d+[.)]\s*)/, '');
    const hit = CHANGE_VERB.exec(t);
    if (hit) return { change: hit[0], relayed: false, rest: t };
    const relay = RELAY.exec(t);
    if (relay) { const asked = CHANGE_VERB.exec(t.slice(relay[0].length)); return { change: asked ? asked[0] : null, relayed: true, rest: '' }; }
    if (NEGATED_VERB.test(t)) {
      const next = NEXT_CLAUSE.exec(t);
      // a negated clause holds nothing more to read: its button or path is the one not to use
      if (!next) return { change: null, relayed: false, rest: '', negated: true };
      t = t.slice(next.index + next[0].length);
      negated = true;
      continue;
    }
    const lead = LEADS.map((re) => re.exec(t)).find(Boolean);
    if (!lead) break;
    t = t.slice(lead[0].length);
  }
  // rest: the clause from its verb on, past any lead or negated clause, where the other readers look
  return { change: null, relayed: false, rest: t, negated };
}
// A change verb joined by "and" or a comma with an object after it ("and reset the password", ", wipe it"); a
// change word there with no object is a noun ("the install and update history") (evidence review 1 and code
// review round 1 of batch 10).
const JOINED_VERB = new RegExp(`(?:\\band|,)\\s+(${CHANGE_WORD.source})\\s+(?=(?:the|a|an|their|his|her|its|this|that|these|those|it|them|every|all|each|any|only)(?![A-Za-z])|\\[)`, 'i');
// A change word in its plain form, for a path's last stop ("Deleted users" is a list, not a button), and in any form
// after "click", "choose" or "select" (a dropdown value: "Select Disabled"); either one followed by a menu noun is a
// menu, not a button ("Update rings", "Add filters") (code review rounds 2 and 3 of batch 10, classes A2 and A3: an
// any-plural rule dropped "Revoke sessions" and "Remove members"). shortcut: a short list of menu nouns.
const MENU_NOUN = '(?!\\s+(?:rings?|filters?|history|logs?|reports?|status|policies|policy|settings|options|columns?|views?)\\b)';
const CHANGE_PLAIN = `(?:${CHANGE_STEMS.join('|')}|turn (?:on|off))(?![A-Za-z-])${MENU_NOUN}`;
// A button the step clicks, chooses or presses ("Click Wipe Computer", "choose Delete").
const BUTTON_VERB = new RegExp(`\\b(?:click|choose|select|press|tap|pick|hit)\\s+(?:on\\s+)?(?:the\\s+)?["\\u201c]?((?:${CHANGE_WORD.source})${MENU_NOUN})`, 'i');
// The last stop of a portal path when it ends the clause in a change: "→ Reset password," "→ Lock Computer."; a
// menu the path only passes through ("→ Update rings and read the ring") is not one.
const PATH_BUTTON = new RegExp(`^\\s*(${CHANGE_PLAIN})(?:\\s+[^\\s,.;:)]+){0,3}\\s*(?:[.,;:)]|$|\\s+(?:with|for|on)\\b)`, 'i');
const pathButton = (clause) => (clause.includes('→') ? (PATH_BUTTON.exec(clause.split('→').pop()) || [])[1] || null : null);
// A sentence that goes on with the user check a relayed ask began: it opens with a condition ("If it still fails,
// restart the laptop") or with "then" or "and"; any other sentence is the tech's own (evidence review 1 of batch 10).
const RELAY_GOES_ON = /^(?:if|when|once|after|unless|until|otherwise|then|and)\b/i;
// The first change word a step asks for as its verb, or null.
function stepChange(step) {
  const text = String(step).replace(/\*\*|__|`/g, '');
  let relaying = false;
  // a sentence ends at its stop, or at a line break: a bullet under a step is a sentence of its own
  for (const sentence of text.split(/(?<=[.!?;])\s+|\n+/)) {
    if (relaying && RELAY_GOES_ON.test(sentence.replace(OPENING, ''))) continue;
    relaying = false;
    for (const clause of sentence.split(/\bthen\b/i)) {
      const v = openingVerb(clause);
      if (v.change) return v.change;
      if (v.relayed) { relaying = true; break; }
      // the whole clause, unless a negation opened it: then only what follows the negated part (round 3, class A3)
      const read = v.negated ? v.rest : clause;
      const inside = (JOINED_VERB.exec(read) || BUTTON_VERB.exec(read) || [])[1] || pathButton(read);
      if (inside) return inside;
    }
  }
  return null;
}

// The step half of the INVESTIGATE rule: at least one step, and no step whose verb is a change word. With a
// Fix card: the steps, the "Do this" text before the first step, and any card line in no part (a step filed
// after a stray label); "Done when" is not a step, so it keeps batch 9's reading (any change word a negation
// does not open, security review 5), and the parts that only describe or speak are not read (MENTION_PARTS:
// the two messages to the user speak to the customer, "We'll update you within the hour"); a Details line
// mentions a change, it does not ask for one, so Details is not read (batch 9, task 9). With no card (an
// answer in the older format): every numbered line, in any form. shortcut: an older-format answer's prose and
// bullets are not read, since a look-first answer of that form says "don't release" or "don't delete it" in
// them (full run 1's T5); such an answer can only gain a label, never a change, since INVESTIGATE approves
// and applies nothing.
// The card parts that describe or speak, and ask nothing of the tech: what is wrong ("the account is locked"),
// the signal to stop at ("a rule is moving the invoices") and the two user messages. Batch 8's T5 card held
// "moving" in its Stop if line (batch 9, task 9).
const MENTION_PARTS = Object.freeze(['wrong', 'stopIf', ...USER_PARTS]);
function onlyLooks(raw) {
  const answer = plainText(raw);
  const steps = answerSteps(answer);
  const card = fixCard(answer);
  const body = deskBlock(answer).body.split(/\r?\n/);
  const asSteps = [];
  const asMentions = [];
  if (card.present) {
    // a "Do this" line before the first numbered step (the label line's own text, or a bullet) is read as a
    // step; a numbered line starts a step, a wrapped line runs on in it, and a bullet under it starts a new
    // sentence of that step, so its verb is read (code review round 1 of batch 10, class A)
    let numbered = false;
    for (const l of card.lines) {
      // the assumed setup line names systems, it asks for nothing (batch 11, task 2)
      if (MENTION_PARTS.includes(l.part) || l.part === 'assumed') continue;
      if (l.part === 'doneWhen') { asMentions.push(l.text); continue; }
      if (l.part !== 'doThis') { asSteps.push(l.text); continue; }
      const step = STEP.exec(l.text);
      if (step) { numbered = true; asSteps.push(step[2]); continue; }
      if (!numbered) { asSteps.push(l.text); continue; }
      if (l.text.trim()) asSteps[asSteps.length - 1] += LIST_LINE.test(plainText(l.text)) ? `\n${l.text.trim()}` : ` ${l.text.trim()}`;
    }
  } else {
    asSteps.push(...steps, ...body.filter((l) => ANY_STEP.test(l)).map((l) => ANY_STEP.exec(l)[2]));
  }
  let change = null;
  let where = null;
  for (const x of asSteps) { change = stepChange(x); if (change) { where = x; break; } }
  if (!change) for (const x of asMentions) { change = changeIn(x); if (change) { where = x; break; } }
  // where: the step (with its bullets) or card line that holds the change, for a reader to quote
  return { steps, looks: steps.length > 0 && change === null, change, where };
}

// The text without its first non-blank line when that line is the mode line (answer-format section 9): one pass, shared
// by the printers and the reply check (code review 1 of batch 12).
function withoutModeLine(text) {
  const lines = String(text || '').split(/\r?\n/);
  const at = lines.findIndex((l) => l.trim() !== '');
  if (at >= 0 && MODE_LINE.test(lines[at])) lines.splice(at, 1);
  return lines.join('\n');
}

module.exports = { MODE_LINE, CARD_HEADING, NEXT_SECTION, withoutModeLine, ASSUMED_LINE, defaultOrgTokens, PARTS, STEP_BUDGET, CARD_LABEL_WORDS, cardSlots, slotsOver, USER_PARTS, userMessageProblems, changeIn, stepChange, deskBlock, fixCard, cardProblems, commandIn, deskOnlyIn, DEFAULT_FACTS, defaultFactsIn, answerChecks, answerSteps, onlyLooks, words, sentences, CHANGE_WORD };
