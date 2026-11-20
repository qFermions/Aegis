'use strict';
// claims.js: every device or directory statement in a draft, held to the app's lookup log (apps/slack/DESIGN.md).
//
// lookupClaimProblems(text, log) -> [reason], one per failing sentence. A sentence fails when one of its clauses states
// or claims a directory or device read (Jamf, Fleet, enrolled, last checked in or seen, managed, inventory, a serial,
// encryption or FileVault state, the directory, account status, a license) and the log holds no ok entry of the kind it
// needs: a clause naming Jamf needs a jamf entry, one naming Fleet a fleet entry, a directory or account statement a
// directory entry, and a statement about "your device" that names neither vendor a jamf or a fleet entry. An entry backs
// a claim only when its read found the person or record (found true): a read that found nothing backs none. An empty log
// fails every such clause, with or without an actor ("Your laptop shows as enrolled" fails with no read).
//
// What is not a read, judged clause by clause so it never shields a claim made in the same sentence: the asker's own
// words ("you said ..."), a read that was not made ("I could not check ..."), an instruction ("Check that ..."), a
// condition, a question, a hedge or a rule ("may", "needs to"), a check to come (a checklist line, "Done when:").
//
// Why not scripts/demo/reading-claims.js claimsWithoutCalls: it knows five kinds (docs, dns, tls, http, runbook), reads
// "records" as DNS and "endpoint" as a web check, and skips a sentence with no actor, so a device or directory claim is
// held to nothing there.
// shortcut: a word list, so a claim worded otherwise ("the box phoned home Tuesday") is not read and a plain definition
// ("FileVault encrypts the disk") fails; upgrade to a model-judged row if the drafts show either.

// "Fleet" is the product only with its capital: "the fleet of laptops" is not a Fleet read
const JAMF = /\bjamf\b/i;
const FLEET = /\bFleet(?:DM)?\b/;
const DIRECTORY_TERM = /\b(?:directory|account status|licen[cs](?:e|es|ed)|unlicensed)\b|\baccount (?:is|was|has been|shows(?: as)?|looks)\s+(?:not\s+|now\s+|still\s+)?(?:active|enabled|disabled|locked(?: out)?|suspended|blocked|deactivated|deleted|expired|licensed|unlicensed)\b/i;
const ACCOUNT_NOUN = /\b(?:accounts?|user records?)\b/i;
const DEVICE_NOUN = /\b(?:laptops?|computers?|Macs?|MacBooks?|iMacs?|devices?|endpoints?|hosts?|machines?|PCs?|desktops?|workstations?|phones?|iPhones?|iPads?|tablets?|serial(?: numbers?)?)\b/i;
const STATE = /\b(?:enrolled|unenrolled|re-?enrolled|enrol(?:l)?ments?|last (?:checked[- ]in|check[- ]in|seen|contact(?:ed)?|reported|synced)|checked[- ]in|check[- ]ins?|managed(?!\s+to\b)|unmanaged|supervised|inventory|encrypted|unencrypted|encryption|FileVault|BitLocker|(?:device|computer|host|inventory|asset) records?)\b/i;
const SERIAL_VALUE = /\b[Ss]erial(?: [Nn]umber)?(?:\s+(?:is|was|matches|reads)|:)?\s+[A-Z0-9]{5,40}\b/;
const DEVICE_STATUS = /\b(?:online|offline)\b/i;
const PRODUCT_REPORT = /\b(?:[Jj]amf|JAMF|Fleet)\b(?:'s)?[^;]{0,200}?\b(?:shows?|showed|showing|lists?|listed|listing|reports?|reported|says|said|records?|recorded|returned|returns|found|finds|has no|had no|knows?|see|sees|saw)\b|\b[Aa]ccording to (?:[Jj]amf|JAMF|Fleet|the directory)\b/;
const ACTOR = /\b(?:I|I've|I have|I'm|we|we've|we have|Aegis|Aegis has)\s+(?:(?:also|just|already|now|first|then|quickly|briefly|can|could|was able to|were able to|have)\s+){0,2}(?:checked|looked|read|re-?read|reviewed|queried|inspected|confirmed|verified|pulled|found|see|saw|searched|ran|tested|scanned|pinged)\b/i;

const NEG = String.raw`(?:could not|couldn't|cannot|can't|can not|did not|didn't|do not|don't|does not|doesn't|have not|haven't|has not|hasn't|had not|hadn't|was not able to|wasn't able to|were not able to|weren't able to|am not able to|am unable to|was unable to|were unable to|unable to|not able to|never|have no way to|had no way to)`;
const NOT_MADE_VERB = String.raw`(?:check(?:ed)?(?![- ]in\b)|look(?:ed)?|read|access(?:ed)?|reach(?:ed)?|quer(?:y|ied)|confirm(?:ed)?|verif(?:y|ied)|run|ran|pull(?:ed)?|open(?:ed)?|search(?:ed)?|say|tell|know)`;
const NOT_MADE = new RegExp([
  String.raw`\b(?:I|I've|I'm|we|we've|we're|Aegis)\b[^.;!?]{0,30}?\b${NEG}\s+(?:yet\s+|been able to\s+|get to\s+)?${NOT_MADE_VERB}\b`,
  String.raw`\b(?:no|don't have|do not have|without)\s+(?:\w+\s+)?access\b`,
  String.raw`\b(?:was|were|has|have|had|is|are)\s+not\s+(?:been\s+|yet\s+)?(?:checked(?![- ]in\b)|looked up|read|queried|verified|confirmed)\b`,
  String.raw`\bno\s+(?:\w+\s+){0,2}(?:lookup|read|check)\s+(?:was|has been|could be|is|ran)\b`,
  String.raw`\bwithout\s+(?:a\s+|any\s+)?(?:checking|looking|reading|lookup|read)\b`,
].join('|'), 'i');
const ASKER = /\byou (?:said|say|mentioned|mention|told|wrote|reported|described|noted|shared|sent|pasted)\b|\baccording to you\b|\b(?:in|from|per) your (?:message|ticket|note|screenshot|post|paste|report)\b|\byour (?:message|ticket|note|screenshot|post|paste|report) (?:says|said|shows|showed|mentions|mentioned)\b/i;
const QUESTION = /^(?:is|are|was|were|do|does|did|can|could|would|will|has|have|should|what|which|when|where|who|why|how)\b[^]*\?$/i;
const CONDITIONAL = /^(?:if|unless|in case|should|whether)\b/i;
const TEMPORAL = /^(?:once|when|after|before|until|as soon as)\b/i;
const PERFECT = /\b(?:have|has)\b|'ve\b/i;
const HEDGE = /\b(?:may|might|would|should|will|won't|possibly|probably|likely|perhaps|maybe|usually|typically|normally|generally|often|needs?|requires?|required|must|has to|have to|whether)\b|\bcould\b(?!\s+not\b)|\bcan\b(?!'t|not|\s+not\b|\s+see\b)|\bgoing to\b|'ll\b/i;
const IMPERATIVE = /^(?:check|open|ask|confirm|verify|look|make|ensure|run|go|have|send|restart|reboot|sign|try|enroll|re-?enroll|search|find|review|compare|use|click|select|read|pull|request|reach|contact|update|install|wait|keep|give|follow|navigate|choose|add|assign|reset|re-?run|re-?check|escalate|record|write|plug|connect|turn|launch|start|quit|log|collect|capture|gather|take|mark|flag|close|move|remove|grant|disable|enable|lock|unlock|wipe|retire|test|share|post|forward|attach|upload|download|save|copy|paste|type|enter|press|hold|unplug|power|leave|do|don't|never|avoid|stop)\b/i;
const LEAD = /^(?:(?:and|but|so|then|also|first|next|now|please|finally|because|however|though|although|while|whereas|yet)\b[\s,]*)+/i;
const LABEL = /^[A-Z][A-Za-z' ]{0,30}:\s+/;
const CHECKLIST = /^\s*(?:[-*+]\s*)?\[[ xX]?\]/;
const FUTURE = /^\s*(?:[-*+]\s+|\d+[.)]\s+)?(?:Done when|Stop if|Verify|Test|Check|Read[- ]?back|Ask next|Rollback|Undo)\s*:/i;
const BULLET = /^\s*(?:#{1,6}\s+|[-*+]\s+|\d+[.)]\s+)/;
// a fronted reason ("Since your laptop is managed, ...") is a statement of its own, whatever the main clause says
const REASON_FIRST = /^((?:since|because|as|given that|now that)\b[^,]{1,160}),\s*/i;
const SPLIT = /\s*;\s*|,\s*(?=(?:and|but|so|while|whereas|although|though|yet|however|because|it|its|it's|your|the|this|that|I|I've|we|Aegis|they|their|Jamf|JAMF|Fleet|is)\b)|\s+(?=(?:but|whereas|although|though|however|because)\b)|\s+and\s+(?=(?:it|its|it's|your|the|this|that|I|I've|we|Aegis|they|their)\b)/;

// whitespace runs are collapsed first: the clause split would take time quadratic in a long run of spaces
const sentencesOf = (text) => String(text || '').replace(/[‘’]/g, "'").split(/\r?\n/)
  .map((line) => line.replace(/\s+/g, ' '))
  .filter((line) => !CHECKLIST.test(line) && !FUTURE.test(line))
  .map((line) => line.replace(BULLET, '').replace(/[*`]/g, '').replace(/(?<![A-Za-z0-9])_+|_+(?![A-Za-z0-9])/g, '').trim())
  .flatMap((line) => line.split(/(?<=[.!?])\s+(?=\S)/))
  .map((s) => s.trim())
  .filter(Boolean);

// The kinds of read one clause needs: [] when it claims none. carry: the clause before was a first-person check, so a
// clause that only names a source ("..., Fleet and the directory") is part of that check.
function needsOf(raw, carry) {
  const clause = raw.replace(LEAD, '').trim();
  if (!clause || ASKER.test(clause) || NOT_MADE.test(clause) || QUESTION.test(clause)) return { needs: [], actor: false };
  const actor = ACTOR.test(clause);
  const head = clause.replace(LABEL, '').replace(LEAD, '');
  if (TEMPORAL.test(head) && (!actor || PERFECT.test(clause))) return { needs: [], actor: false };
  if (!actor && (IMPERATIVE.test(head) || HEDGE.test(clause))) return { needs: [], actor: false };
  const jamf = JAMF.test(clause);
  const fleet = FLEET.test(clause);
  const directory = DIRECTORY_TERM.test(clause) || (actor && ACCOUNT_NOUN.test(clause));
  const deviceState = STATE.test(clause) || SERIAL_VALUE.test(clause) || (DEVICE_STATUS.test(clause) && DEVICE_NOUN.test(clause));
  const device = deviceState || (actor && DEVICE_NOUN.test(clause));
  const claims = actor ? (jamf || fleet || directory || device)
    : (PRODUCT_REPORT.test(clause) || deviceState || DIRECTORY_TERM.test(clause) || (carry && (jamf || fleet)));
  if (!claims) return { needs: [], actor: false };
  const needs = [];
  if (jamf) needs.push('jamf');
  if (fleet) needs.push('fleet');
  if (directory) needs.push('directory');
  if (device && !jamf && !fleet) needs.push('jamf or fleet');
  return { needs, actor };
}

function lookupClaimProblems(text, log) {
  const read = new Set((Array.isArray(log) ? log : []).filter((e) => e && e.ok === true && e.found === true).map((e) => e.kind));
  const backed = (need) => (need === 'jamf or fleet' ? read.has('jamf') || read.has('fleet') : read.has(need));
  const out = [];
  for (const sentence of sentencesOf(text)) {
    if (CONDITIONAL.test(sentence.replace(LABEL, '').replace(LEAD, ''))) continue;
    const missing = new Set();
    let carry = false;
    for (const clause of sentence.replace(REASON_FIRST, '$1; ').split(SPLIT)) {
      const { needs, actor } = needsOf(clause, carry);
      carry = actor;
      for (const need of needs) if (!backed(need)) missing.add(need);
    }
    if (missing.size) {
      const kinds = [...missing].join(', ');
      out.push(`"${sentence.slice(0, 120)}" states a ${kinds} read, and the lookup log holds no ok ${kinds} entry`);
    }
  }
  return out;
}

module.exports = { lookupClaimProblems };
