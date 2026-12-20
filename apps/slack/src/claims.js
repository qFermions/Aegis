'use strict';
// claims.js: every device or directory statement in a draft, held to the app's lookup log (apps/slack/DESIGN.md).
//
// lookupClaimProblems(text, log) -> [reason], one per failing sentence. A sentence fails when one of its clauses states
// or claims a directory or device read (Jamf, Fleet, enrolled, last checked in or seen, managed, inventory, a serial,
// encryption or FileVault state, the directory, account status, a license) and the log holds no ok entry of the kind it
// needs: a clause naming Jamf needs a jamf entry, one naming Fleet a fleet entry, a directory or account statement a
// directory entry, and a statement about "your device" that names neither vendor a jamf or a fleet entry. An entry backs
// a claim only when its read found the person or record (found true): a read that found nothing backs none. An empty log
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
  String.raw`\bno\s+(?:\w+\s+){0,2}(?:lookup|read|check)\s+(?:was|has been|could be|is|ran)\b`,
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
  .flatMap((line) => line.split(/(?<=[.!?])\s+(?=\S)/))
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

// The kinds of read one clause needs: [] when it claims none. carry: the clause before was a first-person check, so a
// clause that only names a source ("..., Fleet and the directory") is part of that check. opener: the clause is from a
// comma-less opener's part (R3-C2, hedged()).
function needsOf(raw, carry, opener) {
  const clause = raw.replace(LEAD, '').trim();
  if (!clause || QUESTION.test(clause)) return { needs: [], actor: false };
  // the asker's words and a read not made cover themselves and what follows them; what stands before them is judged
  // (R2-C1: "Jamf shows your Mac as enrolled and nothing else was checked.", "... enrolled, as you said.")
  const exempt = [ASKER.exec(clause), NOT_MADE.exec(clause)].filter(Boolean).sort((a, b) => a.index - b.index)[0];
  if (exempt) return exempt.index ? needsOf(clause.slice(0, exempt.index), carry, opener) : { needs: [], actor: false };
  const named = ACTOR.test(clause) || NAMED_ACTOR.test(clause);
  const passive = PASSIVE.exec(clause);
  const actor = named || Boolean(passive);
  const head = clause.replace(LABEL, '').replace(LEAD, '');
  if (TEMPORAL.test(head) && (!actor || PERFECT.test(clause))) return { needs: [], actor: false };
  if (!named && (IMPERATIVE.test(head) || hedged(clause, passive, opener))) return { needs: [], actor: false };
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

function lookupClaimProblems(text, log) {
  const read = new Set((Array.isArray(log) ? log : []).filter((e) => e && e.ok === true && e.found === true).map((e) => e.kind));
  const backed = (need) => (need === 'jamf or fleet' ? read.has('jamf') || read.has('fleet') : read.has(need));
  const out = [];
  for (const said of sentencesOf(text)) {
    const missing = new Set();
    const forms = formsOf(pastOwnLine(said, log));
    // as written and with a check said as a noun read as "I checked", so the second reading frees nothing the first refused
    for (const sentence of new Set([...forms, ...forms.map(asRead)])) {
      const head = sentence.replace(LABEL, '').replace(LEAD, '');
      // an opening condition covers itself only, up to its first comma or semicolon; with none, up to the first word that
      // states a read, and an opening time with none is also judged from there, unless the whole sentence is a question (R2-C1)
      const condition = CONDITION_FIRST.exec(head);
      const judged = [[condition ? head.slice(condition[0].length) : CONDITIONAL.test(head) ? '' : sentence, false], [BARE_OPENER.test(head) && !QUESTION.test(head) ? fromFirstClaim(head) : '', true]].filter(([part]) => part);
      const check = FUTURE.test(sentence);
      for (const [part, opener] of judged) {
        for (const split of [SPLIT, SPLIT_PRODUCT, SPLIT_REASON]) {
          let carry = false;
          for (const clause of part.replace(REASON_FIRST, '$1; ').split(split)) {
            const { needs, actor } = needsOf(clause, carry, opener);
            carry = actor;
            for (const need of needs) if (!backed(need) && !(check && NOT_IN_A_CHECK.has(need))) missing.add(need);
          }
        }
      }
    }
    if (missing.size) {
      const kinds = [...missing].join(', ');
      out.push(`"${said.slice(0, 120)}" states a ${kinds} read, and the lookup log holds no ok ${kinds} entry`);
    }
  }
  return out;
}

// breaker round 5, B: a clause states nothing found when no state is left once its negated states are taken out ("not
// enrolled yet", "isn't enrolled or managed", "unmanaged"); "enrolled, not retired" still names "enrolled"
const NEGATED_STATE = new RegExp(String.raw`(?:\b(?:no|not|never|nothing|none)\b|n't\b)\s+(?:(?:yet|been|be|being|ever|even|currently|fully|properly|really|actually|longer|still|is|are|was|were)\s+){0,2}[\w-]+(?:,?\s+(?:or|nor)\s+[\w-]+)*|\b(?:un|non-?)(?:enrolled|managed|encrypted|supervised|compliant|registered|listed|known)\b`, 'gi');
const negatedOnly = (clause, entries) => !lookupClaimProblems(String(clause).replace(NEGATED_STATE, ' '), entries).length;

module.exports = { lookupClaimProblems, ACCOUNT_STATE_CLAIM, softJoined, formsOf, SPLIT_REASON, readOnly, negatedOnly };
