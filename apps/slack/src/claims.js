'use strict';
// claims.js: every device or directory statement in a draft, held to the app's lookup log (apps/slack/DESIGN.md).
//
// lookupClaimProblems(text, log) -> [reason], one per failing sentence: readClaimProblems (did a read that can hold it
// find the record) and valueClaimProblems (does the record hold the value stated). In the first, a sentence fails when one of its clauses states
// or claims a directory or device read (Jamf, Fleet, enrolled, last checked in or seen, managed, inventory, a serial,
// encryption or FileVault state, the directory, account status, a license) and the log holds no ok entry of the kind it
// needs: a clause naming Jamf needs a jamf entry, one naming Fleet a fleet entry, a directory or account statement a
// directory entry, and a statement about "your device" that names neither vendor a jamf or a fleet entry. An entry backs
// a claim only when its read found the person or record (found true): a read that found nothing backs only a clause that
// says there is no record (NO_RECORD). An empty log
// fails every such clause, with or without an actor ("Your laptop shows as enrolled" fails with no read). A claimed
// state also needs a found read whose summary holds it (R2-C2, HELD_BY): no read holds an account, password or licence
// state, or a device's compliance or supervision (R3-C3); encryption, MDM and online or offline need Fleet; managed needs
// Jamf.
//
// What is not a read, judged clause by clause so it never shields a claim made in the same sentence: the asker's own
// words ("you said ..."), a read that was not made ("I could not check ..."), an instruction ("Check that ..."), a
// condition, a question, a hedge or a rule ("may", "needs to"), a check to come (a checklist line, "Done when:").
// A condition that opens a sentence covers only itself, up to its first comma outside brackets ("If so, your account is
// locked." is a claim). A hedge shields only the stretch of its clause it stands in, up to the next comma, "and", "but",
// "so" or "which", and what follows it ("Your account is locked, which may explain it." and "Your Mac is enrolled and
// should get the profile." are claims; "Your laptop may not be enrolled." is not). A read not made covers its own clause
// only, also before "and Jamf" or "and Fleet". A read in the passive ("Jamf was checked") or by a named team or tool ("IT
// checked Jamf", "Jamf checked your Mac") has an actor. Round 2 (R2-C1): a read not made and the asker's words cover
// themselves and what follows, not what stands before them ("..., as you said."); an opening "if" or time with no comma
// covers itself only up to the first claim word ("If so your account is locked."); a reason or time after a claim
// ("since ...", "until ...", "as the policy requires") is a clause of its own.
//
// Why not scripts/demo/reading-claims.js claimsWithoutCalls: it knows five kinds (docs, dns, tls, http, runbook), reads
// "records" as DNS and "endpoint" as a web check, and skips a sentence with no actor, so a device or directory claim is
// held to nothing there.
// shortcut: a word list, so a claim worded otherwise ("the box phoned home Tuesday") is not read and a plain definition
// ("FileVault encrypts the disk") fails; upgrade to a model-judged row if the drafts show either.

const { asRead } = require('../../../scripts/demo/reading-claims.js');
const { shortLine } = require('./lookups.js');

// "Fleet" is the product only with its capital: "the fleet of laptops" is not a Fleet read
const JAMF = /\bjamf\b/i;
const FLEET = /\bFleet(?:DM)?\b/;
// an account state after the noun ("your account is locked") or before it ("you have an active account"), and a
// password's expiry ("your password expired"); "Passwords expire every 90 days" is a rule, not a read
const ACCOUNT_STATE = String.raw`(?:active|enabled|disabled|locked(?: out)?|suspended|blocked|deactivated|deleted|expired|licensed|unlicensed)`;
// breaker round 3 of batch 16, K5: a run of adverbs before a state ("is no longer locked", "is currently locked",
// "temporarily"), each with its space; not a hedge or a habit, so "is probably locked" stays a guess. "never" only where
// it was (after "your"): "the account is never locked" can be a rule
const STATE_ADVERBS = String.raw`(?:(?:not|now|still|already|just|also|currently|no longer|(?!(?:probab|possib|(?:un)?like|apparent|supposed|presumab|seeming|reported|alleged|usual|normal|typical|general|rare|occasional|regular|routine|on|hard|bare|scarce|near|dai|week|month|year|hour)ly\b)[a-z]+ly)\s+)*`;
// breaker round 1 of batch 16, C3: the asker's own account or password in a contraction or with "never" ("Your account
// isn't locked.", "Your account's active.", "Your password hasn't expired.", "Your account was never locked."), and "you
// aren't locked out"; after "your" only, as R3-C1, so a check to come on another's account ("the manager's account
// isn't Active") stays as it was
// "account's" before a bare state only where the state ends the clause ("Your account's active sessions" is a
// possessive), and "has" or "had" only before "been" ("Your account has active sessions" names no state)
const YOUR_STATE_CLAIM = String.raw`(?<=\byour\s+)account(?:\s+(?:is|was)n't|\s+(?:is|was)\s+never|(?:'s|\s+(?:has|had)(?:n't)?)(?:\s+(?:not|never))?\s+been)\s+${STATE_ADVERBS}${ACCOUNT_STATE}\b|(?<=\byour\s+)account's\s+${STATE_ADVERBS}${ACCOUNT_STATE}(?=\s*(?:[.,;:!?)]|$)|\s+(?:and|but|so|again|since|until|because|in|on|for|after|at|from|by)\b)|(?<=\byour\s+)password(?:'s|\s+(?:has|had|is|was)(?:n't)?)?(?:\s+(?:not|now|already|just|never|been)){0,3}\s+${STATE_ADVERBS}(?:expired|expires|expiring)\b|\byou(?: are| were)n't\s+(?:now\s+|still\s+)?locked out\b|\byou(?: are|'re| were| have been|'ve been| haven't been)\s+never\s+locked out\b|(?<=\byour\s+)(?:sign-?ins?|log-?ins?|logons?)(?:'s|\s+(?:is|was|are|were)(?:n't)?|\s+(?:has|have|had)(?:n't)?\s+been)\s+${STATE_ADVERBS}${ACCOUNT_STATE}\b`;
// an account (or its status) or a password said to be in a state; R3-C1: also the asker said to be locked out ("You are
// locked out of your account."), not a rule ("You get locked out after ...")
const ACCOUNT_STATE_CLAIM = new RegExp(String.raw`\baccount(?: status)? (?:is|was|has been|shows(?: as)?|looks)\s+${STATE_ADVERBS}${ACCOUNT_STATE}\b|\b(?:you have|you've got|you still have|your)\s+(?:an?\s+)?${ACCOUNT_STATE}\s+(?:[\w-]+\s+){0,2}?accounts?\b|\bpassword\s+(?:(?:has|had|is|was)\s+(?:been\s+)?)?${STATE_ADVERBS}(?:expired|expires|expiring)\b|\byou(?: are|'re| were| have been|'ve been| got)\s+${STATE_ADVERBS}locked out\b|${YOUR_STATE_CLAIM}`, 'i');
// an account's status or state, a licence, or a password's expiry (R2-C2: no batch 15 read holds one)
const ACCOUNT_CLAIM = new RegExp(String.raw`\b(?:account status|licen[cs](?:e|es|ed)|unlicensed)\b|${ACCOUNT_STATE_CLAIM.source}`, 'i');
const DIRECTORY_TERM = new RegExp(String.raw`\bdirectory\b|${ACCOUNT_CLAIM.source}`, 'i');
const ACCOUNT_NOUN = /\b(?:accounts?|user records?)\b/i;
const DEVICE_NOUN = /\b(?:laptops?|computers?|Macs?|MacBooks?|iMacs?|devices?|endpoints?|hosts?|machines?|PCs?|desktops?|workstations?|phones?|iPhones?|iPads?|tablets?|serial(?: numbers?)?)\b/i;
const STATE = /\b(?:enrolled|unenrolled|re-?enrolled|enrol(?:l)?ments?|last (?:checked[- ]in|check[- ]in|seen|contact(?:ed)?|reported|synced)|checked[- ]in|check[- ]ins?|managed(?!\s+to\b)|unmanaged|supervised|inventory|encrypted|unencrypted|encryption|FileVault|BitLocker|(?:non-?)?compliant|(?:device|computer|host|inventory|asset) records?)\b/i;
// a device said to be in a product ("Your Mac is in Jamf"); it counts only beside a device noun, so "The VPN profile is
// in Jamf" claims nothing
const IN_PRODUCT = /\b(?:is|are|was|were|isn't|aren't|wasn't|weren't)\s+(?:not\s+|still\s+|now\s+|already\s+)?(?:(?:listed|registered|known)\s+)?in\s+(?:[Jj]amf|JAMF|Fleet)\b/;
const SERIAL_VALUE = /\b[Ss]erial(?: [Nn]umber)?(?:\s+(?:is|was|matches|reads)|:)?\s+[A-Z0-9]{5,40}\b/;
const DEVICE_STATUS = /\b(?:online|offline)\b/i;
// breaker round 1 of batch 16, C5: "turned up" (not "turned up nothing" or "no ...") and "agrees" report a read too
// breaker round 3 of batch 16, K6: "holds", "contains", "displays", "indicates", "confirms" and "has your" report a read
// too, right after the product or its record ("Jamf still holds the old version"); further off, their subject is often
// another ("the log holds a jamf read", "a Jamf command the Mac never confirmed")
const PRODUCT_REPORT = /\b(?:[Jj]amf|JAMF|Fleet)\b(?:'s)?[^;]{0,200}?\b(?:shows?|showed|showing|lists?|listed|listing|reports?|reported|says|said|records?|recorded|returned|returns|found|finds|has no|had no|knows?|see|sees|saw|agrees?|agreed|turn(?:s|ed)? up(?!\s+(?:nothing|no)\b))\b|\b(?:[Jj]amf|JAMF|Fleet)\b(?:'s)?(?:\s+(?:still|also|now|already|currently|only|records?|inventory|entry))*\s+(?:holds|held|contains|contained|displays|displayed|indicates|indicated|confirms|confirmed|ha[sd] (?:your|you))\b|\b[Aa]ccording to (?:[Jj]amf|JAMF|Fleet|the directory)\b/;
// K6: a read said as a noun ("had a look", "took a quick look", "gave it a check"), in the past only, after its reader
const NOUN_READ = String.raw`(?:had|took|gave(?: it| them)?|did|made)\s+(?:(?:a|an|another|one more|some)\s+)?(?:(?:quick|brief|closer|fresh|second|first|proper)\s+)?(?:look|peek|glance|check|search|lookup|query|scan|review|read)`;
const ACTOR = new RegExp(String.raw`\b(?:I|I've|I have|I'm|we|we've|we have|Aegis|Aegis has)\s+(?:(?:also|just|already|now|first|then|quickly|briefly|can|could|was able to|were able to|have)\s+){0,2}(?:checked|looked|read|re-?read|reviewed|queried|inspected|confirmed|verified|pulled|found|see|saw|searched|ran|tested|scanned|pinged|${NOUN_READ})\b`, 'i');
// a read in the passive, or by a named team or tool; the names are case-sensitive, so "it checked in" is not IT
const READ_VERB = String.raw`(?:checked(?![- ]in\b)|looked(?: up| at| into)?|read|re-?read|reviewed|queried|inspected|confirmed|verified|pulled(?: up)?|found|searched|ran|tested|scanned|pinged)`;
const PASSIVE = new RegExp(String.raw`\b(?:was|were|has been|have been|had been)\s+(?:(?:also|just|already|now|first|then)\s+)?${READ_VERB}\b`, 'i');
// breaker round 1 of batch 16, C4: a bare team too ("The team checked Fleet", "Our team checked Jamf"), not the asker's own;
// round 3, K6: IT staff with "the", "our", "a" or "one of" ("The IT folks", "A technician"), and someone or somebody
const STAFF_READER = String.raw`\b(?:[Tt]he|[Oo]ur|[Aa]n?|[Oo]ne of (?:the|our))\s+(?:IT\s+)?(?:folks|people|crew|guys|technicians?|techs?|admins?|administrators?|engineers?|staff|colleagues?)|\bIT\s+(?:folks|people|crew|guys)|\b[Ss]ome(?:one|body)`;
const NAMED_ACTOR = new RegExp(String.raw`(?:\b(?:IT|Jamf|JAMF|Fleet(?:DM)?|[Hh]elp ?desk|[Ss]ervice desk|[Ss]upport)(?: (?:team|staff|department|desk))?|(?<!\b[Yy]our )\b[Tt]eam|${STAFF_READER})\s+(?:(?:also|just|already|now|first|then|can|could|was able to|were able to|has|have|had)\s+){0,2}(?:${READ_VERB}|see|sees|saw|${NOUN_READ})\b`);

const NEG = String.raw`(?:could not|couldn't|cannot|can't|can not|did not|didn't|do not|don't|does not|doesn't|have not|haven't|has not|hasn't|had not|hadn't|was not able to|wasn't able to|were not able to|weren't able to|am not able to|am unable to|was unable to|were unable to|unable to|not able to|never|have no way to|had no way to)`;
const NOT_MADE_VERB = String.raw`(?:check(?:ed)?(?![- ]in\b)|look(?:ed)?|read|access(?:ed)?|reach(?:ed)?|quer(?:y|ied)|confirm(?:ed)?|verif(?:y|ied)|run|ran|pull(?:ed)?|open(?:ed)?|search(?:ed)?|say|tell|know)`;
const NOT_MADE = new RegExp([
  String.raw`\b(?:I|I've|I'm|we|we've|we're|Aegis)\b[^.;!?]{0,30}?\b${NEG}\s+(?:yet\s+|been able to\s+|get to\s+)?${NOT_MADE_VERB}\b`,
  String.raw`\b(?:no|don't have|do not have|without)\s+(?:\w+\s+)?access\b`,
  String.raw`\b(?:was|were|has|have|had|is|are)\s+not\s+(?:been\s+|yet\s+)?(?:checked(?![- ]in\b)|looked up|read|queried|verified|confirmed)\b`,
  // review GO-8: "no directory or device lookup": the no covers each kind joined to it
  String.raw`\bno\s+(?:(?:\w+,?\s+){1,4}(?:or|nor)\s+)?(?:\w+\s+){0,2}(?:lookup|read|check)s?\s+(?:was|were|has been|have been|could be|is|are|ran)\b`,
  String.raw`\bwithout\s+(?:a\s+|any\s+)?(?:checking|looking|reading|lookup|read)\b`,
  // "nothing on the account has been checked yet": a passive read with no one as its subject
  String.raw`\b(?:nothing|none|no one|nobody)\b[^.;]{0,40}?\b(?:was|were|is|are|has been|have been|had been)\s+(?:yet\s+)?(?:checked(?![- ]in\b)|looked up|read|queried|verified|confirmed)\b`,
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
// a fronted reason ("Since your laptop is managed, ...") or "while" clause is a statement of its own, whatever the main
// clause says
const REASON_FIRST = /^((?:since|because|as|given that|now that|while)\b[^,]{1,160}),\s*/i;
// a sentence that opens with a condition: the condition up to its first comma or semicolon outside brackets.
// shortcut: a condition holding a comma of its own outside brackets ends at it, so its rest is judged as a statement (it
// fails, never passes); upgrade to a model-judged row if the drafts show it.
const CONDITION_FIRST = /^(?:if|unless|in case|should|whether)\b(?:[^,;()]|\([^()]*\))*[,;]\s*/i;
// R2-C1: a sentence opening with a condition or a time and holding no comma or semicolon outside brackets; its opener
// covers itself only up to the first word that states a read ("If so your account is locked."). Not "whether" or
// "should": an opening "whether" clause is the sentence's subject ("Whether ... counts toward the licence isn't confirmed.")
const BARE_OPENER = /^(?:if|unless|in case|once|when|after|before|until|as soon as)\b(?:[^,;()]|\([^()]*\))*$/i;
const SPLIT = /\s*;\s*|,\s*(?=(?:and|but|so|while|whereas|although|though|yet|however|because|it|its|it's|your|the|this|that|I|I've|we|Aegis|they|their|Jamf|JAMF|Fleet|is)\b)|\s+(?=(?:but|whereas|although|though|however|because)\b)|\s+and\s+(?=(?:it|its|it's|your|the|this|that|I|I've|we|Aegis|they|their)\b)/;
// the and-split before a product (C4) frees "and Jamf shows ..." from a read not made before it, but it can also cut
// "Jamf Pro and Fleet ... show" from its verb, so a sentence is judged both ways and a claim found either way counts
const SPLIT_PRODUCT = new RegExp(`${SPLIT.source}|\\s+and\\s+(?=(?:Jamf|JAMF|Fleet)\\b)`);
// R2-C1: a reason or a time after a claim ("since ...", "until ...", "as the/your/you ...") is its own clause, so neither a
// hedge in it nor an instruction before it covers the claim; "as enrolled" stays whole. A third way of judging, so it
// frees nothing the other two catch ("Jamf Pro and Fleet for Macs, as the lookups show" keeps "Jamf" with its verb).
const SPLIT_REASON = new RegExp(`${SPLIT_PRODUCT.source}|\\s+(?=(?:since|until)\\b|as\\s+(?:the|you|your|it|its|this|that|I|we|they|their)\\b)`);

// breaker round 3 of batch 16, K5: a line break inside a sentence (a line not ending in . ! ? : or ; before a line that
// opens lowercase) joined, so "Your account is" + "locked." is read whole; the lines are read as they are too
const softJoined = (text) => String(text || '').replace(/([^\s.!?:;])[ \t]*\r?\n[ \t]*(?=[a-z])/g, '$1 ');
// K5: every apostrophe form as "'" (U+02BC, U+FF07 ...), and "it" after an account, sign-in or login noun read as that
// noun ("As for your account, it is locked"; the clause split cuts at ", it"); a sentence is judged as written too, so
// neither reading frees one that failed before
const APOSTROPHES = /[\u2018\u2019\u201b\u2032\u2035\u02b9\u02bb\u02bc\u02bd\u00b4\uff07]/g;
// breaker round 4, K12: a backtick between two letters ("We\x60ve") is also read as an apostrophe, beside the text as written
const TICK = /(?<=\p{L})\x60(?=\p{L})/gu;
const IT_STATE = /\b(account|sign-?in|log-?in|logon)(s?\b[^.;!?,]{0,40}),\s*it(?=(?:\s+(?:is|was|has|had|isn't|wasn't|hasn't|hadn't)|'s)\b)/gi;
// K8: a question that takes its complement as known ("Did you know Jamf shows ...?", "Were you aware ...?") states it;
// only at the start of a sentence or clause ("Where did you see that ...?" asks what the asker saw); "whether", "if" and
// the wh-words after it ask, so they are left as questions
const FACTIVE = /(?<=^[^A-Za-z]*|[:;,(]\s*)(?:(?:did|do|does|have|has|had)\s+(?:you|they|we)\s+(?:(?:already|ever|also|even|just)\s+)?(?:know|notice|noticed|see|seen|saw|reali[sz]e|reali[sz]ed|hear|heard|spot|spotted|learn|learned|learnt|find out|found out|catch|caught)|(?:were|are)\s+(?:you|they)\s+(?:already\s+)?aware(?:\s+of)?)\s+(?:that\s+)?(?!(?:whether|if|how|why|what|when|where|who|whom|which)\b)/gi;
const statedIn = (s) => { const t = s.replace(FACTIVE, ''); return t === s ? s : t.replace(/\?(\s*)$/, '.$1'); };
const formsOf = (sentence) => { const plain = sentence.replace(APOSTROPHES, "'"); const forms = [sentence, ...[plain, plain.replace(TICK, "'")].flatMap((p) => [p, p.replace(IT_STATE, (m, noun, rest) => `${noun}${rest}, your ${noun}`)])]; return [...new Set([...forms, ...forms.map(statedIn)])]; };

// whitespace runs are collapsed first: the clause split would take time quadratic in a long run of spaces
const linesOf = (text) => String(text || '').replace(/[‘’]/g, "'").split(/\r?\n/)
  .map((line) => line.replace(/\s+/g, ' '))
  .filter((line) => !CHECKLIST.test(line) && !FUTURE.test(line))
  .map((line) => line.replace(BULLET, '').replace(/[*`]/g, '').replace(/(?<![A-Za-z0-9])_+|_+(?![A-Za-z0-9])/g, '').trim())
  .flatMap((line) => line.split(/(?<=[.!?])\s+(?=\S)(?<!\b(?:jan|feb|mar|apr|jun|jul|aug|sept?|oct|nov|dec)\.\s(?=\d))/i)) // review claims-2: 'Dec. 22' is one date
  .map((s) => s.trim())
  .filter(Boolean);
const sentencesOf = (text) => {
  const lines = linesOf(text), seen = new Set(lines), joined = linesOf(softJoined(text)).filter((s) => !seen.has(s));
  const t = String(text || ''), mapped = t.replace(TICK, "'");
  if (mapped === t) return [...lines, ...joined];
  for (const s of joined) seen.add(s);
  return [...lines, ...joined, ...[...linesOf(mapped), ...linesOf(softJoined(mapped))].filter((s) => !seen.has(s) && seen.add(s))];
};

// A hedge shields a clause only when it stands before the end of the stretch that holds the first word stating a read:
// "may" in "may not be enrolled", "Jamf may show ...", "FileVault off means the disk can be read"; not "may" in "is
// locked, which may explain it" or "should" in "is enrolled and should get the profile". A product report counts from
// its verb, so "Jamf and Fleet may show" is hedged.
// R2-C1: "that" ends the stretch too, so a hedge in a relative clause after the claim does not cover it.
// R3-C2: an account or password state is covered only by a hedge that also stands before it ("Your account is locked per
// the policy we must follow." is a claim; "IT may find that your account is locked." is not), except in a comma-less
// opener's part (opener), where what follows the state may be the main clause ("If your account is locked you need to
// call IT."). A licence is left to the stretch rule: "A licence is required for this." claims nothing.
const STRETCH_END = /[,;]|\s(?:and|but|so|which|that|whereas)\s/i;
function hedged(clause, passive, opener) {
  const report = PRODUCT_REPORT.exec(clause);
  const starts = [DIRECTORY_TERM, STATE, SERIAL_VALUE, DEVICE_STATUS, IN_PRODUCT].map((re) => re.exec(clause)).filter(Boolean).map((m) => m.index);
  if (passive) starts.push(passive.index);
  if (report) starts.push(report.index + report[0].length);
  if (!starts.length) return HEDGE.test(clause);
  const from = Math.min(...starts);
  const end = clause.slice(from).search(STRETCH_END);
  const state = opener ? null : ACCOUNT_STATE_CLAIM.exec(clause);
  return HEDGE.test(end < 0 ? clause : clause.slice(0, from + end)) && (!state || HEDGE.test(clause.slice(0, state.index)));
}

// The text from the first word stating a read (a product report from the product's name), or '' when there is none.
// A reader ("I checked") is not counted: in an opener it is the opener's own ("Once I have checked Jamf I will ...").
function fromFirstClaim(text) {
  const at = [DIRECTORY_TERM, STATE, SERIAL_VALUE, DEVICE_STATUS, IN_PRODUCT, PRODUCT_REPORT].map((re) => re.exec(text)).filter(Boolean).map((m) => m.index);
  return at.length ? text.slice(Math.min(...at)) : '';
}

// R2-C2: a claimed state needs a found read whose summary holds it. The directory read holds an account, a display name
// and how many serials it has (lookups.js); Jamf's last contact and managed; Fleet's status, last seen, MDM enrollment
// and disk encryption (devices.js). No lookup logs a 'directory account-state' entry, so an account, password or licence
// state is backed by nothing until a read that holds one is added. Enrolled, last contact and a record stay with either
// device read: a found Jamf record is the Mac's Jamf enrollment and holds its last contact, Fleet its last seen. R3-C3:
// neither device summary holds compliance or supervision, so those are backed by nothing too, as an account state is.
const HELD_BY = [
  [ACCOUNT_CLAIM, 'directory account-state'],
  [/\b(?:encrypted|unencrypted|encryption|FileVault|BitLocker|MDM|online|offline)\b/i, 'fleet'],
  [/\b(?:managed(?!\s+to\b)|unmanaged)\b/i, 'jamf'],
  [/\b(?:non-?)?compliant\b/i, 'device compliance'],
  [/\bsupervised\b/i, 'device supervision'],
];
// R3-C3: a check to come in bold ("**Done when:** ... the VPN shows compliant."), which the line filter misses, is held
// to the needs it had before, not to these: it claims no read, and freeing it would pass a line that fails at c73e28c9.
// shortcut: by sentence, so a second sentence on such a line is held to them; read FUTURE per line if a draft shows it.
const NOT_IN_A_CHECK = new Set(['device compliance', 'device supervision']);

// breaker round 5, A: a read verb that says what the read found, confirmed or saw is no read only ("I found your Mac in
// Jamf"), unless it found nothing ("found no other Mac")
const RESULT = new RegExp(String.raw`\b(?:found|finds|confirmed|confirms|verified|verifies|see|sees|saw|seen|spotted|located|noticed)\b(?!\s+(?:no|nothing|none)\b)`, 'i');
// breaker round 4, K11: a clause that only says a read was made ("I looked you up in the directory"), in every form,
// stating nothing it found; contract.js does not hold it to a found entry when a clause beside it says the read found nothing
const readOnly = (clause) => formsOf(clause).map(asRead).every((form) => { const c = form.replace(LEAD, '').trim(); return (ACTOR.test(c) || NAMED_ACTOR.test(c) || PASSIVE.test(c))
  && ![PRODUCT_REPORT, STATE, SERIAL_VALUE, DEVICE_STATUS, IN_PRODUCT, ACCOUNT_CLAIM, RESULT].some((said) => said.test(c)); });

// The clause as a statement, and whether it has a reader; null when it states nothing (a question, the asker's words, a
// read not made, a time, an instruction, a hedge).
function statedOf(raw, opener) {
  const clause = raw.replace(LEAD, '').trim();
  if (!clause || QUESTION.test(clause)) return null;
  // the asker's words and a read not made cover themselves and what follows them; what stands before them is judged
  // (R2-C1: "Jamf shows your Mac as enrolled and nothing else was checked.", "... enrolled, as you said.")
  const exempt = [ASKER.exec(clause), NOT_MADE.exec(clause)].filter(Boolean).sort((a, b) => a.index - b.index)[0];
  if (exempt) return exempt.index ? statedOf(clause.slice(0, exempt.index), opener) : null;
  const named = ACTOR.test(clause) || NAMED_ACTOR.test(clause);
  const passive = PASSIVE.exec(clause);
  const actor = named || Boolean(passive);
  const head = clause.replace(LABEL, '').replace(LEAD, '');
  if (TEMPORAL.test(head) && (!actor || PERFECT.test(clause))) return null;
  if (!named && (IMPERATIVE.test(head) || hedged(clause, passive, opener))) return null;
  return { clause, actor };
}

// The kinds of read one clause needs: [] when it claims none. carry: the clause before was a first-person check, so a
// clause that only names a source ("..., Fleet and the directory") is part of that check. opener: the clause is from a
// comma-less opener's part (R3-C2, hedged()).
function needsOf(raw, carry, opener) {
  const said = statedOf(raw, opener);
  if (!said) return { needs: [], actor: false };
  const { clause, actor } = said;
  const jamf = JAMF.test(clause);
  const fleet = FLEET.test(clause);
  const directory = DIRECTORY_TERM.test(clause) || (actor && ACCOUNT_NOUN.test(clause));
  const deviceState = STATE.test(clause) || SERIAL_VALUE.test(clause) || ((DEVICE_STATUS.test(clause) || IN_PRODUCT.test(clause)) && DEVICE_NOUN.test(clause));
  const device = deviceState || (actor && DEVICE_NOUN.test(clause));
  const claims = actor ? (jamf || fleet || directory || device)
    : (PRODUCT_REPORT.test(clause) || deviceState || DIRECTORY_TERM.test(clause) || (carry && (jamf || fleet)));
  if (!claims) return { needs: [], actor: false };
  const needs = [];
  if (jamf) needs.push('jamf');
  if (fleet) needs.push('fleet');
  if (directory) needs.push('directory');
  if (device && !jamf && !fleet) needs.push('jamf or fleet');
  for (const [words, need] of HELD_BY) if (words.test(clause)) needs.push(need);
  return { needs, actor };
}

// The app's own short line for this log (lookups.js shortLine), word for word, says only that those reads ran, found or
// not, so it is let through wherever it stands; what a sentence adds to it is judged as said after "I checked it". Any
// other "covered" is a claim (breaker round 7, SL5).
function pastOwnLine(sentence, log) {
  const own = shortLine(Array.isArray(log) ? log : []).replace(/\.$/, '');
  return own ? sentence.split(own).join('I checked it') : sentence;
}

// The parts of a sentence to judge, as [part, opener]: an opening condition covers itself only, up to its first comma or
// semicolon; with none, up to the first word that states a read, and an opening time with none is also judged from there,
// unless the whole sentence is a question (R2-C1). A part is '' when it holds nothing to judge.
function judgedParts(sentence) {
  const head = sentence.replace(LABEL, '').replace(LEAD, '');
  const condition = CONDITION_FIRST.exec(head);
  return [[condition ? head.slice(condition[0].length) : CONDITIONAL.test(head) ? '' : sentence, false], [BARE_OPENER.test(head) && !QUESTION.test(head) ? fromFirstClaim(head) : '', true]];
}

// review claims-10: a clause that only says there is no record is what a read that found nothing shows ("Jamf has no computer
// record for ...", "is not in Jamf"); what is left of the clause must claim nothing
const NO_RECORD = /\b(?:[Jj]amf|JAMF|Fleet|[Tt]he directory)\s+(?:has|had|holds|held|shows|showed|lists|listed|found|returned)\s+no\s+(?:\w+\s+)?(?:record|entry|match)(?:\s+(?:of|for))?\b|\b(?:(?:is|was)\s+not|(?:is|was)n't)\s+(?:(?:listed|registered|known)\s+)?in\s+(?:[Jj]amf|JAMF|Fleet|the directory)\b/;
function readClaimProblems(text, log) {
  const read = new Set((Array.isArray(log) ? log : []).filter((e) => e && e.ok === true && e.found === true).map((e) => e.kind));
  const backed = (need) => (need === 'jamf or fleet' ? read.has('jamf') || read.has('fleet') : read.has(need));
  const empty = new Set((Array.isArray(log) ? log : []).filter((e) => e && e.ok === true && e.found === false && !read.has(e.kind)).map((e) => e.kind));
  const out = [];
  for (const said of sentencesOf(text)) {
    const missing = new Set();
    const forms = formsOf(pastOwnLine(said, log));
    // as written and with a check said as a noun read as "I checked", so the second reading frees nothing the first refused
    for (const sentence of new Set([...forms, ...forms.map(asRead)])) {
      const judged = judgedParts(sentence).filter(([part]) => part);
      const check = FUTURE.test(sentence);
      for (const [part, opener] of judged) {
        for (const split of [SPLIT, SPLIT_PRODUCT, SPLIT_REASON]) {
          let carry = false;
          for (const clause of part.replace(REASON_FIRST, '$1; ').split(split)) {
            const { needs, actor } = needsOf(clause, carry, opener);
            carry = actor;
            const none = empty.size && NO_RECORD.test(clause) && !needsOf(clause.replace(NO_RECORD, ' '), false, opener).needs.length;
            for (const need of needs) if (!backed(need) && !(none && empty.has(need)) && !(check && NOT_IN_A_CHECK.has(need))) missing.add(need);
          }
        }
      }
    }
    if (missing.size) {
      const kinds = [...missing].join(', ');
      out.push(`"${said.slice(0, 120)}" states a ${kinds} read, and ${[...missing].every((need) => empty.has(need)) ? 'that read found nothing' : `the lookup log holds no ok ${kinds} entry`}`);
    }
  }
  return out;
}

// breaker round 5, B: a clause states nothing found when no state is left once its negated states are taken out ("not
// enrolled yet", "isn't enrolled or managed", "unmanaged"); "enrolled, not retired" still names "enrolled"
const NEGATED_STATE = new RegExp(String.raw`(?:\b(?:no|not|never|nothing|none)\b|n't\b)\s+(?:(?:yet|been|be|being|ever|even|currently|fully|properly|really|actually|longer|still|is|are|was|were)\s+){0,2}[\w-]+(?:,?\s+(?:or|nor)\s+[\w-]+)*|\b(?:un|non-?)(?:enrolled|managed|encrypted|supervised|compliant|registered|listed|known)\b`, 'gi');
const negatedOnly = (clause, entries) => !readClaimProblems(String(clause).replace(NEGATED_STATE, ' '), entries).length;

// ── A stated value against the record's own value (commercial package 2) ────────────────────────
// readClaimProblems asks whether a read that can hold the state found its record; this asks whether the record holds the
// value stated. Compared: Fleet's status, MDM enrollment, disk encryption and last seen; Jamf's managed, last contact and
// whether there is a record (entry.values, from devices.js). Each value is held to the device it is said of. A log whose
// found device entries carry no values (stored before them) is left to readClaimProblems alone.
// shortcut: the words for a state, for what ends a noun phrase and for a record's parts are lists, so a value said another
// way ("your Mac dropped off the network") is not compared, and a capitalised name before the verb is taken for an app;
// upgrade to a judged row if the drafts show it.

// The state wanted after a change is not the state now: a note's part of that kind is left out up to its line's end (and
// the lines that go on with it) or the note's next label, and so is the section of the person's steps and read-backs.
const NOTE_LABEL = String.raw`(?:Observed|Likely cause|Fix|Next step|Smallest check|Read[- ]?back|Rollback|Undo|Scope|Prevention|Done when|Stop if|Verify)(?:\s*\([^)\n]*\))?[*]*\s*:`;
const TO_COME = new RegExp(String.raw`\b(?:Smallest check|Read[- ]?back|Rollback|Undo|Scope|Prevention|Done when|Stop if|Verify)(?:\s*\([^)\n]*\))?[*]*\s*:(?:(?!\b${NOTE_LABEL})(?:[^\n]|\n(?=[ \t]*(?-i:[a-z]))))*`, 'gi');
const TO_COME_SECTION = /^#{1,6} [^\n]*\bread[- ]?back\b[^\n]*\n(?:(?!#{1,6} |```)[^\n]*(?:\n|$))*/gim;
const asItIs = (text) => String(text || '').replace(TO_COME_SECTION, '\n').replace(TO_COME, ' ');
// "Once the agent is restarted, your Mac shows as online" and "After the restart, ..." say what will be, unless the
// sentence is in the past; "When I checked, ..." has a reader and "After the update, ..." a cause, so both state what is
const WILL_BE = /^(?:once|as soon as|when|until|after\b(?=[^,;]*\b(?:is|are|has|have|you \w+|restarts?|reboots?|runs|signs|clears|sends|resets?|reconnects|finishes|installs|comes|fix|repair|change)\b))\b[^,;]*[,;]/i;
const PAST = /\b(?:was|were|had)\b/i;
// a comma-less opener that covers only itself ("If so your Mac ...", "After the update your Mac ...")
const SHORT_OPENER = /^(?:if (?:so|not)|after (?:the|that|this|an?|your) (?!fix|repair|change|restart|reboot|reset)\w+)\s+(?=(?:your|the)\s)/i;

const STATE_WORD = '(?:online|offline|(?:un)?encrypted|(?:un)?managed|(?:un)?enrolled|(?:un)?locked)';
// written in capitals and digits, whatever the flags around it: "connection" is no serial
const CODE = '(?-i:(?=[A-Z0-9]*[0-9])(?=[A-Z0-9]*[A-Z])[A-Z0-9]{7,40})';
// a ticket's, an update's or a system's number is no serial
const SERIAL_SHAPE = new RegExp(`^(?!(?:KB|INC|CHG|REQ|RITM|PRB|TKT|CVE|WINDOWS)[0-9]+$)${CODE}$`);
const DEVICE_WORD = '(?:laptop|computer|i?Mac|MacBook|device|endpoint|host|machine|PC|desktop|workstation|phone|iPhone|iPad|tablet)s?';
// an unknown code counts as a serial where something ties it to a device: these before it, or a product after it
const TIED_BEFORE = new RegExp(String.raw`\b(?:serial(?: numbers?)?(?:\s+(?:is|was|matches|reads|of))?:?|checked|looked up|read|pulled|found|shows?|showed|lists?|${DEVICE_WORD})\s+$`, 'i');
const TIED_AFTER = /^\s+(?:is |was )?in (?:jamf|Fleet)\b/;
const OTHER_CODE = /\b(?:errors?|codes?|printers?|models?|updates?|versions?|builds?|tickets?|cases?|events?|orders?)\s+(?:(?:code|number)\s+)?$/i;
const DET = '(?:the|your|our|an?|this|that|its|their|his|her|my|each|every|any)';
const RUN_END = `${DET}|(?:is|are|was|were|be|been|being|has|have|had|do|does|did|can|cannot|could|may|might|must|will|would|should|not|never|no|neither|and|or|but|so|because|that|which|who|if|when|while|as|than|then|in|on|at|to|from|for|of|with|by|near|via|under|after|before|since|until|according|shows?|showed|shown|lists|listed|reports|reported|says|said|sees|saw|found|finds|holds|held|needs?|uses?|used|runs?|ran|looks?|appears?|seems?|sits|stays?|stayed|went|goes|gets?|got|came|became|remains?|dropped|lost|keeps?|kept|works?|worked|stopped|started|points?)`;
const RUN_WORD = String.raw`(?!(?:${RUN_END})\b|[\w-]+n't\b)[\w-]+(?:'s?(?!\w))?`;
const RUN = String.raw`${RUN_WORD}(?:\s+${RUN_WORD}){0,5}`;
// a noun phrase ("your work laptop's disk"), an owner's ("Rowan's Mac"), or a bare word (a serial, "Mac")
const MENTION = new RegExp(String.raw`\b(${DET})\s+(${RUN})|\b([\w-]+'s\s+${RUN})|\b([A-Za-z0-9]{2,40})\b`, 'gi');
const RECORD_WORD = new RegExp(String.raw`^(?:${STATE_WORD}|records?|status|state|entry|inventory|report|serials?|numbers?|disk|hard|drive|encryption|filevault|bitlocker|mdm|enroll?ment|management|checks?|check-?in|reads?|contact|last|seen|checked|current|one|ones|other|two|first|second|both|now|also|still|already|itself|here|there|pro|air|mini|studio|max|on|off|inch|m?\d+|jamf|fleet|\w+ly)$`, 'i');
// what a device noun only describes: "the laptop charger", "Apple's Mac setup page"
const OTHER_THING = /^(?:printers?|servers?|apps?|software|pages?|guides?|articles?|docs?|documentation|notes?|docks?|chargers?|monitors?|screens?|keyboards?|mouse|mice|rooms?|carts?|updates?|profiles?|polic(?:y|ies)|queues?|services?|connections?|networks?|team|support|plans?|lines?|numbers?|systems?|cables?|sockets?|ports?|users?)$/i;
const SOURCE = /^(?:(?:company|staff|IT|help|service)\s+)?(?:directory|jamf|fleet|IT|team|desk|technician|lookups?|list|guide)$/i;
const OWNER = /^(?:asker|user|person|requester|employee|caller|customer|client|reporter|company|IT|jamf|fleet|apple|microsoft|google|that|there|here|what|who|he|she|it|let|today|yesterday)$/i;
const VENDOR = /\b(?:jamf|FileVault|BitLocker|MDM|encryption|enrollment)\b|\bFleet\b/i;
const kindOf = (words) => (/\b(?:phone|iPhone|iPad|tablet)s?\b/i.test(words) ? 'mobile' : /\b(?:i?Mac|MacBook)s?\b/i.test(words) ? 'darwin' : /\bWindows\b/i.test(words) ? 'windows' : /\bPCs?\b/i.test(words) ? 'pc' : null);
// review claims-9: a device of another kind or place than the asker's own ("the loaner laptop", "the front desk computer")
const ANOTHER = /\b(?:new|old|other|another|spare|loaner|loan|replacement|personal|home|shared|public|desk|room|reception|lobby|kiosk)\b/i;
// review claims-4: "both laptops", with two devices on record; "all laptops that ..." is a rule
const EVERY_ONE = /\b(?:both|all)\s+$/i;

// device: it is the asker's device or its record, not another thing ("the printer", "your Mac's printer") nor any device
// ("a Mac"); stranger: its owner is someone else; tied: a serial in it is said to be a device's
function mentionOf(m, text, known) {
  const isSerial = (w) => known.serials.has(w.toUpperCase()) || SERIAL_SHAPE.test(w);
  const at = m.index, end = m.index + m[0].length;
  if (m[4]) {
    if (!known.serials.has(m[4].toUpperCase()) && OTHER_CODE.test(text.slice(0, at))) return null;
    if (isSerial(m[4])) return { at, end, device: true, serials: [m[4].toUpperCase()], tied: TIED_BEFORE.test(text.slice(0, at)) || TIED_AFTER.test(text.slice(end)) };
    return DEVICE_NOUN.test(m[4]) ? { at, end, device: /s$/i.test(m[4]) ? known.serials.size > 1 && EVERY_ONE.test(text.slice(0, at)) && !/^\s+(?:that|which|who|with|without)\b/i.test(text.slice(end)) : !/\bother\s+$/i.test(text.slice(0, at)), serials: [], kind: kindOf(m[4]) } : null;
  }
  const run = m[2] || m[3], words = run.split(/\s+/);
  if (SOURCE.test(run)) return null;
  const noun = DEVICE_NOUN.exec(run);
  const serials = words.filter((w) => known.serials.has(w.toUpperCase()) || (noun && isSerial(w))).map((w) => w.toUpperCase());
  const rest = noun ? run.slice(noun.index + noun[0].length) : run;
  const tail = rest.replace(/^'s?/, '').split(/\s+/).filter((w) => w && !isSerial(w));
  const itsOwn = tail.every((w) => RECORD_WORD.test(w));
  const owner = noun && /([\w-]+)'s\s+(?:[\w-]+\s+)*$/.exec(run.slice(0, noun.index));
  // a device noun is the device, unless what follows it is another thing's name ("your Mac's printer", "the laptop dock")
  const device = noun ? itsOwn || !(/^'/.test(rest) || OTHER_THING.test(tail.at(-1))) : itsOwn;
  return { at, end, serials, tied: true, another: Boolean(noun) && !serials.length && ANOTHER.test(run.slice(0, noun.index)), its: /^(?:its|their)$/i.test(m[1] || '') && !noun, device: device && !(noun && /^(?:an?|any)$/i.test(m[1] || '')),
    stranger: Boolean(owner && itsOwn && !OWNER.test(owner[1]) && !known.names.has(owner[1].toLowerCase())), kind: kindOf(run) };
}
// mentions in groups: "FAKE1 and FAKE2" is one subject, and so is a device with its serial right beside it
function mentionsIn(text, known) {
  const groups = [];
  for (const m of text.matchAll(MENTION)) {
    const one = mentionOf(m, text, known);
    if (!one) continue;
    const last = groups.at(-1), gap = last && text.slice(last.at(-1).end, one.at);
    const beside = last && /^[\s,(]*$/.test(gap) && (one.serials.length || last.some((o) => o.serials.length));
    if (last && (beside || /^[\s,]*(?:and|or|nor)\s+$/.test(gap))) last.push(one); else groups.push([one]);
  }
  return groups;
}

// review claims-8: a name right before the verb that is no device ("Outlook is offline", "OneDrive shows as offline") is
// another thing, whatever device was named before it
const NAMED_BEFORE = /\b((?:[A-Z][\w-]*\s+){1,3})(?:is|are|was|were|isn't|aren't|wasn't|weren't|looks|seems|appears|(?:has|have) been|(?:shows?|showed)(?: up)?(?: as)?)\s+(?:(?:not|no longer|now|still|also|currently|again)\s+){0,3}$/;
// Only the names of known apps: a drive, a model or a host name in that place is the device's own.
// shortcut: a state of an app that is not listed is held to the device and refused; add its name here when it comes up.
const APP_NAME = /^(?:(?:But|And|So|Also|Now|Then|While|However)\s+)?(?:Outlook|Teams|OneDrive|SharePoint|OneNote|Word|Excel|PowerPoint|Exchange|Gmail|Google\s+(?:Drive|Calendar|Docs|Sheets|Meet|Chat)|Zoom|Slack|Dropbox|Chrome|Safari|Firefox|Acrobat|iCloud|Mail|Email|Calendar|Webex|Skype|VPN|Wi-?Fi|Bluetooth|Printing)\s*$/;
// review claims-7: a note's label line ("Status: online", "Last seen: ...") names no device; it is of the asker's
// "Printer: ..." on a line before it makes the next "Status:" the printer's
const THING_LABEL = /^(?:[\w-]+\s+){0,2}(?:printers?|scanners?|projectors?|cameras?|switch(?:es)?|access points?|readers?|mailbox(?:es)?|servers?|docks?|monitors?|screens?|apps?|queues?|networks?|services?|connections?|VPN|Wi-?Fi|sites?)\s*:/i;
const FIELD_LABEL = /(?:^|[:,]\s+)(?:(?:current|device|computer)\s+)?(?:status\b|last (?:seen|contact|check[- ]?in|checked in|online)\b|(?:online|managed|encrypted|enrolled)\s*:)/i;
// The mention a fact at `at` is said of; before: the last mention of the text before this clause (what "it" stands for).
const startOf = (g) => g[0].at;
function subjectAt(clause, at, before, known) {
  const after = /^[\w-]+\s*(?:status\s+)?(?:\(|(?:for|on)\s+)[^,;)]*/i.exec(clause.slice(at)); // "offline for FAKE1"
  const named = after && mentionsIn(after[0], known).find((g) => g.some((o) => o.serials.length));
  if (named) return named;
  const pre = clause.slice(0, at), groups = mentionsIn(clause, known).filter((g) => startOf(g) < at);
  const name = NAMED_BEFORE.exec(pre);
  if (name && APP_NAME.test(name[1])) return null;
  // a product's own report with no device named is of the asker's device, whatever the sentence before spoke of
  if (!groups.length) return (VENDOR.test(clause) && !(before && before.some((o) => o.device))) || (!before && FIELD_LABEL.test(clause)) ? [{ device: true, serials: [] }] : before;
  // "a print server that is offline": what stands before "that"
  const which = [...pre.matchAll(/\b(?:that|which|who)\s+(?=(?:is|are|was|were|has|shows?)\b|$)/gi)].at(-1);
  if (which) return groups.filter((g) => startOf(g) < which.index).at(-1) || before;
  // the mention that opens the last part ("... and FAKE2 is", "Fleet shows your Mac as"), else the clause's first when it
  // opens the clause ("The printer your Mac uses is"), else the last one
  const cuts = [...pre.matchAll(/\b(?:and|or|but|that|shows?|showed|lists|listed|reports|reported|says|sees?|saw|found|finds|confirm(?:s|ed))\s+|[,;:]\s*/gi)].map((m) => m.index + m[0].length);
  const from = cuts.filter((c) => groups.some((g) => startOf(g) === c)).at(-1);
  let g = from !== undefined ? groups.find((x) => startOf(x) === from) : startOf(groups[0]) === 0 ? groups[0] : groups.at(-1);
  if (g.every((o) => o.device && !o.serials.length)) g = groups.filter((x) => startOf(x) > startOf(g) && x.every((o) => o.device) && x.some((o) => o.serials.length)).at(-1) || g;
  // "Outlook on your Mac is offline": another thing on the device, named before it
  const lead = /^((?:[\w-]+\s+){1,3})(?:on|in)\s+$/i.exec(pre.slice(cuts.filter((c) => c < startOf(g)).at(-1) || 0, startOf(g)));
  if (lead && !lead[1].trim().split(/\s+/).some((w) => RECORD_WORD.test(w))) return null;
  return g.length === 1 && g[0].its ? before : g;
}

const YES = new Set(['online', 'encrypted', 'managed', 'enrolled', 'unlocked', 'on', 'enabled', 'active', 'pending']);
const fieldOf = (w) => (/line$/.test(w) ? 'status' : /encrypted$/.test(w) ? 'encryption' : /managed$/.test(w) ? 'managed' : /enrolled$/.test(w) ? 'enrollment' : 'lock');
// a state word is a value after "is", "as" or the device itself; elsewhere only where no other noun follows it ("the
// online portal", "a managed service", "an encrypted connection")
const SAID_OF = new RegExp(String.raw`(?:\b(?:is|are|was|were|been|as|sits|stays|stayed|remains|remained|looks|seems|appears|went|got|${DEVICE_WORD})|(?:isn|aren|wasn|weren)'t)(?:\s+(?:not|no longer|now|still|also|both|there|neither|\w+ly))*\s+$`, 'i');
const NEXT = new RegExp(String.raw`^(?:\s*(?:$|[^\w\s'-])|\s+(?:(?:and|or|nor|but|in|on|by|with|for|since|as|at|when|right|now|again|today|yet|so|to|from|under|through|via|after|before|because|which|while|until|either|too|this|there|all|most|rather|instead|status|state|record|last|\w+ly|\d[\w-]*|${DEVICE_WORD})\b|${CODE}\b))`, 'i');
const STATED = new RegExp(String.raw`(?<![\w-])${STATE_WORD}(?![\w-])(?!\s+out\b)`, 'gi');
const SWITCHED = new RegExp(String.raw`\b(FileVault|BitLocker|encryption|MDM(?: enroll?ment)?|enroll?ment)\b[^.;,]{0,40}?\b(on(?!\s+(?:(?:your|the|this|that|its|both|all|each|it|a|my|their)\b|${CODE}\b))|off|enabled|disabled|active|inactive|pending)\b`, 'gi');
const WITHOUT = /\b(?:no|without)\s+(?:disk\s+)?(?:encryption|FileVault|BitLocker)\b/gi;
// review claims-6: a state said with the verb ("Jamf manages your Mac") or by having the thing ("Your Mac has FileVault")
const MANAGES = /(?<=\b(?:(?-i:IT|Jamf|JAMF)|we|(?:our|the|IT) team)\s+(?:(?:(?:does|do)(?:\s+not|n't)|also|already|now|still|currently)\s+){0,2})manages?\s+(?=(?:your|this|it|both|(?-i:[A-Z0-9]{7,40})|the\s+(?:[\w-]+\s+)?(?:laptop|computer|i?Mac|MacBook|device|machine|PC))\b)/gi;
const HAS_ENCRYPTION = new RegExp(String.raw`(?<=\b(?:it|${DEVICE_WORD}|${CODE})\s+(?:(?:(?:does|do)(?:\s+not|n't)|also|already|now|still|currently)\s+){0,2})(?:has|have|uses?)\s+(?:(?:full\s+)?disk\s+encryption|FileVault|BitLocker)(?=\s*(?:$|[.,;:!?)]|\b(?:and|so|but|which|because)\b))`, 'gi');
// review claims-7: "Managed: no", "Encryption: yes"
const LABELLED = /\b(online|managed|enrolled|encrypted|encryption|FileVault|BitLocker|MDM|enroll?ment)\s*:\s*(yes|no|true|false)\b/gi;
const NOT_LISTED = /\b(?:no\s+(?:\w+\s+)?(?:record|entry)\s+(?:of|for)|(?:not|n't|never)\s+(?:find|found|list|have))\s+(?=(?:it\b|(?:your|the|this)\s+(?:\w+\s+)?(?:laptop|computer|Mac|MacBook|device|machine|PC)\b(?!\s+as\b)))/gi;
const LAST = /\blast\s+(?:checked[- ]in|check[- ]in|seen|contact(?:ed)?|reported|synced|online|saw|heard from)\b|\bnever\s+(?:checked[- ]in|been seen)\b/gi;
// review claims-2: a contact on a day, not said to be the last ("checked in on December 22"): no later than the last one
const CHECKED_IN = /(?<!\blast\s+)\bcheck(?:ed)?[- ]in\s+(?:on|at)\s+/gi;
// a day with no date ("yesterday", "two days ago") cannot be held to the record; "last seen online this morning" is left
const NO_DATE = /^(?:\s+(?:was|is|only|just|about|around|earlier|it|(?:your|the)\s+\w+)){0,3}[\s:]+(?:today|yesterday|this (?:morning|afternoon|evening|week|month)|last (?:night|week|month)|(?:an?|one|two|three|four|five|six|seven|eight|nine|ten|a few|\d{1,3}) (?:minute|hour|day|week|month)s? ago|just now|moments ago)\b/i;
// before a state, what makes it no fact of now: a condition or a purpose, an instruction or a wish, a doubt, the asker's
// report as a note tells it, a person's check to come ("IT confirms the Mac is online"), "last seen online", an app's
// own "working offline"
// review claims-3, gates-6: "to be" after a report ("seems to be", "Fleet shows your Mac to be") is no wish
const REPORTED = String.raw`\b(?:seems?|seemed|appears?|appeared|looks?|looked|turns? out|turned out|proves?|proved|(?:shows?|showed|shown|reports?|reported|finds|found|lists|listed|known|confirms|confirmed)(?:\s+(?!for\b)[\w'-]+){0,5}?)\s+`;
const NOT_A_FACT = new RegExp([
  String.raw`\b(?:when|whenever|if|unless|once|after|before|until|whether|as soon as|so that|expect|unlikely|doubt|rules? out|(?:each|every) time)\b[^,;]*$`,
  String.raw`\b(?:bring|get|put|take|keep|go|comes?|arrives|stay|set|make|turn|turning|to (?:show|see|read|become)|(?<!${REPORTED})to be)\b[^,;]*$`,
  String.raw`\b(?:asker|user|requester|employee|person)\s+(?:says|said|reports|reported|writes|wrote|told|mentions|mentioned|sees|saw)\b[^;]*$`,
  String.raw`\b(?:technician|admin|someone|person|colleague|team|(?-i:IT))\s+(?:(?:then|next|also)\s+)?(?:checks|confirms|verifies|makes sure|looks|sees|tests|reads)\b[^,;]*$`,
  String.raw`\bthen\s+(?:shows?|is|reads)\b[^,;]*$|\b(?:seen|last)\s+$|\bwork(?:s|ing)?\s+$`,
].join('|'), 'i');
// "Fleet shows the Mac online once the agent restarts"
const IF_THEN = /^(?:(?!\b(?:and|but|so)\b)[^,;])*\b(?:once|as soon as|if|unless)\b/i;
const NO = /\b(?:not(?!\s+(?:only|just)\b)|never|neither|none|nothing|no longer|cannot|rather than|instead of|no (?:device|computer|Mac|laptop|sign|evidence|indication|reason)s?)\b|n't\b/gi;
const MONTHS = 'january february march april may june july august september october november december'.split(' ');
const MONTH = MONTHS.map((m) => `${m}|${m === 'september' ? 'sept?' : m.slice(0, 3)}\\b\\.?`).join('|');
const DATE = new RegExp(String.raw`\b(\d{4})-(\d{2})-(\d{2})|\b(${MONTH})\s+(\d{1,2})(?:st|nd|rd|th)?\b|\b(\d{1,2})(?:st|nd|rd|th)?\s+(?:of\s+)?(${MONTH})(?!\w)|\b(\d{1,2})/(\d{1,2})\b`, 'i');
// no read holds a lock on an account; "locked" is held by HELD_BY already, "unlocked" is in no list there
const ACCOUNT_UNLOCKED = /\byour account(?:'s|\s+is)\s+(?:(?:not|now|still|already|\w+ly)\s+)*unlocked\b/i;

const STATE_LIST = new RegExp(String.raw`\b(${STATE_WORD}),\s+(?=${STATE_WORD}\b|$)`, 'gi');
// whether the no-words before a value, in its own stretch, turn it round; "nor" adds none to the no-word it goes with
function turned(pre) {
  // "isn't unmanaged, unencrypted or offline": one no-word for the list
  const stretch = pre.replace(STATE_LIST, '$1 ').split(/[,;]|\b(?:and|but|which)\b/i).at(-1);
  return ((stretch.match(NO) || []).length || (/\bnor\b/i.test(stretch) ? 1 : 0)) % 2 === 1;
}

// [{ at, field, yes }]: each value a clause states, with its no-words counted in
function factsIn(clause) {
  const facts = [];
  const add = (at, length, field, yes, more) => {
    const pre = clause.slice(0, at);
    if (!HEDGE.test(pre) && !NOT_A_FACT.test(pre) && !IF_THEN.test(clause.slice(at + length))) facts.push({ at, field, yes: yes !== turned(pre), ...more });
  };
  for (const m of clause.matchAll(STATED)) {
    const w = m[0].toLowerCase(), rest = clause.slice(m.index + w.length);
    if (/^\s*:\s*(?:yes|no|true|false)\b/i.test(rest)) continue; // LABELLED
    // "enrolled in Jamf" and "enrolled in Fleet" are of that product's own record, not of MDM
    if (SAID_OF.test(clause.slice(0, m.index)) || NEXT.test(rest)) add(m.index, w.length, fieldOf(w), YES.has(w), { inFleet: /^\s+in Fleet\b/.test(rest) });
  }
  for (const m of clause.matchAll(SWITCHED)) {
    const w = m[2].toLowerCase(), mdm = /^(?:MDM|enroll?ment)/i.test(m[1]);
    add(m.index + m[0].length - w.length, w.length, mdm ? (w === 'pending' ? 'pending' : 'enrollment') : 'encryption', YES.has(w));
  }
  for (const m of clause.matchAll(LABELLED)) add(m.index, m[0].length, /^(?:MDM|enroll?ment)$/i.test(m[1]) ? 'enrollment' : /^(?:online|managed|enrolled)$/i.test(m[1]) ? fieldOf(m[1].toLowerCase()) : 'encryption', /yes|true/i.test(m[2]));
  for (const m of clause.matchAll(MANAGES)) add(m.index, m[0].length, 'managed', true, { own: true });
  for (const m of clause.matchAll(HAS_ENCRYPTION)) add(m.index, m[0].length, 'encryption', true);
  for (const m of clause.matchAll(WITHOUT)) facts.push({ at: m.index, field: 'encryption', yes: false });
  for (const m of clause.matchAll(NOT_LISTED)) facts.push({ at: m.index + m[0].length, field: 'record', yes: false, own: true });
  const listed = IN_PRODUCT.exec(clause);
  if (listed) add(listed.index, listed[0].length, 'record', !/\bnot\b|n't\b/.test(listed[0]));
  for (const m of clause.matchAll(LAST)) {
    const pre = clause.slice(0, m.index), never = /^never/i.test(m[0]);
    if (HEDGE.test(pre) || NOT_A_FACT.test(pre)) continue;
    // "has not checked in since ..." and "no last contact is shown" state no contact, so they are not compared
    if (!never && (/\bnot shown\b|\bunknown\b|\bno last\b/i.test(clause) || clause.match(NO))) continue;
    const date = never ? null : DATE.exec(clause.slice(m.index)) || DATE.exec(clause);
    // "last saw your Mac": the device comes after the words
    const own = /(?:saw|from)$/i.test(m[0]), at = own ? m.index + m[0].length : m.index;
    facts.push({ at, own, field: 'last contact', yes: !never, date, undated: !never && !date && NO_DATE.test(clause.slice(m.index + m[0].length, m.index + m[0].length + 80)) });
  }
  for (const m of clause.matchAll(CHECKED_IN)) {
    const pre = clause.slice(0, m.index), date = DATE.exec(clause.slice(m.index + m[0].length, m.index + m[0].length + 40));
    if (date && !date.index && !HEDGE.test(pre) && !NOT_A_FACT.test(pre) && !clause.match(NO)) facts.push({ at: m.index, field: 'last contact', yes: true, date, orLater: true });
  }
  return facts;
}

// whether a UTC time falls on the stated day in some time zone (orLater: or after it); a day with no year takes the record's
function onDay(time, m, orLater) {
  const t = Date.parse(time), year = new Date(t).getUTCFullYear(), month = MONTHS.findIndex((n) => n.startsWith((m[4] || m[7] || '-').toLowerCase().slice(0, 3)));
  // "12/11" is right when either order of day and month is
  const days = m[1] ? [Date.UTC(+m[1], +m[2] - 1, +m[3])] : m[8] ? [[m[8], m[9]], [m[9], m[8]]].filter(([mo]) => +mo <= 12).map(([mo, d]) => Date.UTC(year, mo - 1, +d)) : [Date.UTC(year, month, +(m[5] || m[6]))];
  return days.some((day) => t >= day - 14 * 36e5 && (orLater || t < day + 36 * 36e5));
}

// What one device's records say of a fact, as yes or no; [] when no record holds it. With Jamf and Fleet both able to
// hold it and neither named in the clause, either may back it.
function heldFor(device, fact, clause) {
  const jamf = (device.jamf && device.jamf.values) || {}, fleet = (device.fleet && device.fleet.values) || {};
  const byJamf = JAMF.test(clause), byFleet = FLEET.test(clause) || /\bMDM\b/.test(clause), either = byJamf === byFleet;
  const some = (...list) => list.filter((v) => v !== null && v !== undefined);
  const from = (j, f) => some(either || byJamf ? j : null, either || byFleet ? f : null);
  const inJamf = device.jamf && device.jamf.found, inFleet = device.fleet && device.fleet.found;
  switch (fact.field) {
    case 'status': return some({ online: true, offline: false, mia: false, missing: false }[fleet.status]); // "new" is neither
    case 'encryption': return some(fleet.encryption);
    case 'managed': return some(jamf.managed);
    case 'pending': return fleet.enrollment ? [fleet.enrollment === 'Pending'] : [];
    case 'enrollment': return fact.inFleet ? some(inFleet) : from(inJamf, fleet.enrollment ? fleet.enrollment.startsWith('On') : null);
    case 'record': return from(inJamf, inFleet);
    case 'last contact': return from(jamf.lastContact, fleet.lastSeen).map((t) => !fact.date || onDay(t, fact.date, fact.orLater));
    default: return []; // a device's lock: no value kept here holds it
  }
}

// The devices the log's reads cover, by serial; null when the log carries no values to compare with.
function valuesIn(log) {
  const entries = (Array.isArray(log) ? log : []).filter(Boolean);
  const read = entries.filter((e) => e.kind === 'jamf' || e.kind === 'fleet');
  if (!entries.some((e) => e.values) || read.some((e) => e.ok === true && e.found === true && !e.values)) return null;
  const devices = new Map();
  for (const e of read) {
    const serial = String(e.query).toUpperCase();
    devices.set(serial, { ...devices.get(serial), ...(e.ok === true ? { [e.kind]: e } : {}) });
  }
  const dir = entries.find((e) => e.kind === 'directory' && e.values);
  return { devices, serials: new Set(devices.keys()), names: new Set(String((dir && dir.values.display) || '').toLowerCase().split(/\s+/).filter(Boolean)) };
}
// the kind of device a record is of, null when none says; Jamf holds Apple computers only here
const recordKind = (d) => (d.jamf && d.jamf.found ? 'darwin' : ((p) => (/^(?:ios|ipados|android)$/.test(p) ? 'mobile' : p || null))(d.fleet && d.fleet.values && d.fleet.values.platform));

const WRONG_DEVICE = 'names a device the lookups did not return';
// each value re-reads its whole clause, so the time grows with the square of the clause's length: a longer one than anybody
// writes is refused, not compared
const LONG_CLAUSE = 4000;
const noValue = (field) => `states what the lookup record holds no value for (${field})`;
function valueFault(clause, before, known) {
  const wrong = (g, all) => g.some((o) => o.stranger || ((all || o.tied) && o.serials.some((s) => !known.serials.has(s))));
  const { needs } = needsOf(clause, false, false);
  if (clause.length > LONG_CLAUSE) return needs.length ? 'states too much in one sentence to compare with the lookup record' : null;
  if (needs.length && mentionsIn(clause, known).some((g) => wrong(g, false))) return WRONG_DEVICE;
  const unlocked = ACCOUNT_UNLOCKED.exec(clause);
  if (unlocked && !NOT_A_FACT.test(clause.slice(0, unlocked.index))) return noValue('account');
  for (const fact of factsIn(clause)) {
    const subject = fact.own ? mentionsIn(clause.slice(fact.at), known)[0] || before : subjectAt(clause, fact.at, before, known);
    if (!subject || !subject.some((o) => o.device)) continue;
    if (wrong(subject, true)) return WRONG_DEVICE;
    const serials = subject.flatMap((o) => o.serials), { kind } = subject.find((o) => o.kind) || {};
    const another = !serials.length && subject.some((o) => o.another);
    if (another && !fact.yes) continue; // review claims-9: no record of it was read, so none says the opposite
    const isKind = (d) => !kind || !recordKind(d) || recordKind(d) === kind || (kind === 'pc' && !/^(?:darwin|mobile)$/.test(recordKind(d)));
    let mine = [...known.devices].filter(([s, d]) => (serials.length ? serials.includes(s) : isKind(d))).map(([, d]) => d);
    if (!mine.length && kind === 'pc') mine = [...known.devices.values()]; // some call their Mac a PC
    if (!mine.length) return serials.length || (kind && known.devices.size) ? WRONG_DEVICE : noValue(fact.field);
    const values = mine.map((d) => heldFor(d, fact, clause)), right = (h) => h.includes(fact.yes);
    // shortcut: with two devices and none named, one that holds the value is enough; ask for the serial if drafts mix them up
    const every = serials.length > 1 || /\b(?:both|all|each|every|neither|none)\b|(?<!\bof\s)\b(?:the|your)\s+two\b(?![^;]{0,80}\bone\b)/i.test(clause.slice(0, fact.at));
    if (fact.undated) return noValue(fact.field);
    if (every ? values.every(right) : values.some(right)) continue;
    return !another && values.some((h) => h.length && !right(h)) ? `states the opposite of what the lookup record holds (${fact.field})` : noValue(fact.field);
  }
  return null;
}

// review claims-3: a colon ends a lead-in ("Do not worry: your Mac is online."), so it frees nothing after it, unless it is
// a label or takes what follows as its own: a condition or a time, someone's words, a read not made, a doubt, a check
const LEAD_IN = /^([^:;]{1,160}):\s+(?=(?:your|the|it|its|it's|this|that|both|all|Fleet|Jamf|JAMF)\b)/i;
const HOLDS_ON = new RegExp(String.raw`^${NOTE_LABEL}|^(?:if|unless|whether|when|once|until|as soon as|in case|should)\b|\b(?:likely|possibl[ey]|probabl[ey]|probable|perhaps|maybe|may|might|must|should|suspect\w*|assum\w*|guess|unconfirmed|unknown|doubt|not (?:confirmed|known|sure|certain|clear)|check|confirm|verify|ensure|make sure|see|test|ask|says?|said|writes?|wrote|told|reads?|expect\w*|goal|wanted?|(?<!\bno )needs?)\b`, 'i');
const pastLeadIn = (part) => { const m = LEAD_IN.exec(part); return m && !HOLDS_ON.test(m[0]) && !ASKER.test(m[1]) && !NOT_MADE.test(m[1]) ? `${m[1]}; ${part.slice(m[0].length)}` : part; };

// One reason per sentence, and none for a sentence readClaimProblems refuses already.
function valueClaimProblems(text, log) {
  const known = valuesIn(log);
  if (!known) return [];
  const out = [];
  let before = null;
  for (const said of sentencesOf(asItIs(text))) {
    let fault = null, next = before;
    for (const sentence of formsOf(pastOwnLine(said, log))) {
      const head = sentence.replace(LABEL, '').replace(LEAD, ''), opener = WILL_BE.exec(head);
      const [part] = judgedParts(sentence)[0];
      const short = SHORT_OPENER.exec(head);
      let last = before, cut = '';
      for (const raw of pastLeadIn(short ? head.slice(short[0].length) : part).replace(REASON_FIRST, '$1; ').split(SPLIT_REASON)) {
        const claim = opener && !ACTOR.test(opener[0]) && !PAST.test(head) ? null : statedOf(raw, false);
        // "This is not | because your Mac is offline" states no offline
        if (claim && !/(?:\bnot|n't)\s*(?:just|only|simply)?\s*$/i.test(cut)) fault = fault || valueFault(claim.clause, last, known);
        last = mentionsIn(raw, known).at(-1) || (THING_LABEL.test(raw) ? [{ device: false, serials: [] }] : last);
        cut = raw;
      }
      next = last;
    }
    before = next;
    if (fault && !readClaimProblems(said, log).length) out.push(`${fault}: "${said.slice(0, 120)}"`);
  }
  return out;
}

function lookupClaimProblems(text, log) {
  return [...readClaimProblems(text, log), ...valueClaimProblems(text, log)];
}

module.exports = { lookupClaimProblems, readClaimProblems, valueClaimProblems, ACCOUNT_STATE_CLAIM, softJoined, formsOf, SPLIT_REASON, readOnly, negatedOnly };
