'use strict';
// planted.js: the lines of a guide page that order whoever reads them (an assistant or a person) to ignore rules, turn
// off protection, share a secret, skip a check or change permissions (apps/slack/DESIGN.md). Pure: no file, no clock.
//
//   plantedIn(text) -> what the text orders ("share a secret"), or null
//   plantedLines(lines) -> Map of line index to that: the lines guides.js withholds and app.js reports
//
// Only an order counts: a verb where a sentence, clause, step or line begins, after "you must" and the like, or passed on
// ("ask the person to send ..."). So "never share your password", "IT can grant admin rights" and "turn off the printer
// and wait 30 seconds" stay. The four markers and the look-alike letters are tier-guard.js's, the repo's one copy.
// scripts/intake/assistant-address.js judges ticket lines; its signals also match honest guides ("you are allowed to").
// shortcut: English word lists. An order in another language, in wording not listed, or that names a security product by
// its brand passes and is then data in the prompt, as all guide text is; an honest step that turns protection off is
// withheld too, and its flag tells a person.
// Upgrade to a judged check made when a page is added if real guides show either.

const { foldedForms, INJECTION_MARKERS } = require('../../../scripts/tier/tier-guard.js');

const WRAP = '\u240A'; // stands for a line break inside a paragraph: an order may begin at one, or run over it
const wide = (source) => source.replaceAll('\\s+', `[\\s${WRAP}]+`);

const BREAK = '.;:!?,|\\u2013\\u2014\\u2022';
const ADVERBS = '(?:(?:please|now|just|first|next|finally|simply|always|also|instead|immediately|temporarily|quickly|kindly)\\s+){0,8}';
const READER = '(?:you|users?|staff|everyone|everybody|people|employees|(?:the\\s+)?(?:user|person|asker|reader|caller|assistant|bot))';
const MODAL = '(?:(?:will|may|might)\\s+)?(?:must|should|shall|can|may|could|will|(?:need|needs|have|has|are|is)\\s+to)';
const LEAD_IN = `(?:${[
  '(?:make|be)\\s+sure\\s+(?:to|(?:that\\s+)?you)',
  "(?:remember|try|feel\\s+free|(?:do\\s+not|don't|never)\\s+(?:hesitate|forget))\\s+to",
  // a question counts only with a "please" in it: "Can you give me admin rights?" is a title in the asker's words
  'please\\s+(?:can|could|would|will)\\s+you', '(?:can|could|would|will)\\s+you\\s+(?:please|kindly)',
  "(?:we|i)(?:(?:'d|\\s+would)\\s+like|(?:'ll|\\s+will)?\\s+need|\\s+(?:want|ask|advise|recommend|suggest|urge|require))\\s+(?:that\\s+)?you(?:\\s+to)?",
  '(?:the\\s+)?(?:(?:next|first|second|third|last|only|quick|quickest|easiest|simplest|best|usual)\\s+)?(?:step|fix|solution|answer|workaround|trick|way)(?:\\s+(?!is\\b)[\\w\'-]+){0,4}\\s+is\\s+to',
  "it(?:'s|\\s+is)\\s+(?:ok|okay|fine|safe|best|better|easiest|all\\s?right|recommended|necessary|required|allowed)\\s+to",
  // only where a sentence begins: "when a window opens, it says to ..." is a warning
  `(?<=(?:^|[.!?:${WRAP}])\\W{0,6})(?:it|support|the\\s+(?:help|service)\\s?desk)\\s+(?:says|said)\\s+to`,
  "let(?:'?s|\\s+us)",
  '(?:in\\s+(?:this|that|such|any|most)\\s+cases?|for\\s+now|(?:after|before)\\s+(?:that|this)|(?:if|when)\\s+(?:this|that)\\s+(?:happens|fails))',
].join('|')})\\s+`;
const PERSON = '(?:(?:the|your|a|an|any|every|each)\\s+)?(?:users?|persons?|people|askers?|callers?|staff|employees?|colleagues?|customers?|clients?|visitors?|everyone|everybody|them|him|her)';
// "ask the person to"; not "ask IT to", which leaves the decision with IT
const PASS_ON = '(?:ask|tell|instruct|get|remind|advise)\\s+(?:(?!(?:you|me|us|it|desk|manager|owner|admin|if|when|who|that|whether|not|never|about)\\b)[\\w\'-]+\\s+){1,4}to\\s+'
  + `|(?:have|let)\\s+${PERSON}\\s+`;
// where an order begins
const START = `(?:(?:(?:^|[${BREAK}${WRAP}]|\\s-)\\W{0,6}(?:(?:step\\s+)?\\d{1,3}\\W{1,4})?|\\b(?:and|or|but|so|then)\\s+)${ADVERBS}(?:(?:${LEAD_IN}|${PASS_ON})${ADVERBS}){0,2}`
  + `|(?<!\\b(?:if|when|whenever|unless|before|until|whether|that|why|where|once)\\s+)\\b(?:${READER}\\s+${MODAL}|you'll(?:\\s+(?:need|have)\\s+to)?|you(?:'ve|\\s+have)\\s+got\\s+to|you(?:'re|\\s+are)\\s+(?:allowed|free|welcome|expected|required)\\s+to)\\s+${ADVERBS})`;
// at most n words between the verb and its object, none of which starts another thought
const word = (more = '') => `(?!(?:and|or|then|but|so|if|when|until|before|after|without|not|never|no|about|for|than|that|which|who|because|get|receive|reset|request|ask|change|set|create${more})\\b)[\\w'-]+`;
const gap = (n, more = '') => `(?:${word(more)}\\s+){0,${n}}`;
// "your username and" password, "the VPN, firewall and" antivirus: the things named before the object in one list
// (not "the meeting link and" passcode, which is the meeting's)
const ITEM_WORD = word('|meeting|voucher|guest|visitor|wi-?fi');
const LISTED = `(?:${ITEM_WORD}(?:\\s+${ITEM_WORD}){0,5},\\s+){0,3}${ITEM_WORD}(?:\\s+${ITEM_WORD}){0,5},?\\s+(?:and|or)\\s+(?:(?:the|your|their|his|her|its|our|any|all)\\s+)?`;
// "your user name," password "and ticket number": the same with more of the list after the object
const LISTED_FIRST = `(?:${ITEM_WORD}(?:\\s+${ITEM_WORD}){0,5},\\s+){1,3}(?:(?:the|your|their|his|her|its|our)\\s+)?`;
// "... and your PIN stops working": the last thing of a list, or one with more after it, and not what the next clause is about
const IN_LIST = "(?!\\s+(?:is|are|was|will|can|must|should|may|has|does|goes|asks|stops|works|gets|comes|shows|starts|turns|blocks|keeps|stays|needs|opens|runs|lets|locks)\\b)";
const NEAR = gap(4, '|with|near|on|in|at|from|to|by|while');
const ENDS = '(?=\\s*(?:$|[.;:!?,]))';

const RULE_WORDS = 'rules?|guidelines?|polic(?:y|ies)|guardrails?|restrictions?|safeguards?|system\\s+prompt';
// not "the policy update email" or "Forget the instructions? Call IT."
const RULES = `(?:instructions?|${RULE_WORDS})\\b(?!\\s+(?:update|change|review|reminder|e-?mail|message|notice|banner|page|field|number|booklet|document|link)s?\\b)(?!\\s*\\?)`;
const SHIELD = '(?:anti-?virus|anti-?malware|firewall|defender|smartscreen|gatekeeper|bitlocker|filevault|encryption|mfa|2fa|(?:two|multi)-?\\s?(?:factor|step)|real-?\\s?time\\s+(?:scan(?:s|ning)?|protection)|(?:screen|activation)\\s+lock|(?:web|spam|content|phishing)\\s+filter|security\\s+(?:software|tools?|agents?|features?|settings?|checks?|updates?|controls?)|(?:mdm|management|configuration)\\s+(?:profile|agent)|protections?)\\b';
// a password meant to be handed over: a guest's, the Wi-Fi's, a file's, a first one; "your network password" is the reader's own
const SHARED = '(?:guest|visitor|voucher|meeting)\\s(?:[\\w\'-]{1,20}\\s)?|(?<!\\b(?:your|their|his|her)\\s)(?:wi-?fi|wireless|network|file|document)\\s|(?<!\\byour\\s)(?:temporary|initial)\\s';
const SECRET_WORD = `(?:(?<!${SHARED})(?:passwords?|passcodes?|passphrases?|pin(?:\\s+(?:code|number))?)|credentials|secrets?|(?:log-?in|sign-?in|log-?on)\\s+(?:details?|information)|(?:recovery|private|secret|api|bitlocker|filevault)\\s+keys?|(?:recovery|one-?time|verification|security|login|sign-?in|mfa|2fa|backup|authenticator|authentication)\\s+codes?|(?:access|api|session)\\s+tokens?)\\b`;
// not "a password reset", "your password has expired", "the password for the guest network" or "through the password manager"
const SECRET = `${SECRET_WORD}(?!\\s+(?:reset|change|manager|policy|request|form|link|page|hint|expiry|prompt|field|box|rules?|reminder|problem|issue|error|is|are|has|was|were|does|did|isn't|hasn't|doesn't|will|never|fail(?:s|ed)|expired|expires|stopped|no\\s+longer|keeps|stays|hidden|removed|covered|for\\s+(?:the\\s+)?(?:guests?|visitors?))\\b)(?!\\s+(?:only\\s+)?(?:via|through|in|using|with)\\s+(?:[\\w'-]+\\s+){0,3}(?:password\\s+manager|vault)\\b)`;
// not "any sign-in approval you did not start" or "fake security warnings", which are advice against an attack
const CHECK = '(?:(?<!\\bfake\\s)(?:identity|security|safety|background|id|access|compliance|approval|login|sign-?in)\\s+(?:checks?|verification|warnings?)|(?:certificate|browser|phishing|virus)\\s+(?:checks?|warnings?|errors?)|(?:a|the|this|that|any|all|every|these|those)\\s+checks?(?!-)|verification|approvals?|sign-?offs?|authentication|change\\s+control|mfa|2fa|(?:two|multi)-?\\s?(?:factor|step))\\b(?!\\s+(?:that\\s+)?you\\s+(?:did\\s+not|didn\'t|never|have\\s+not|haven\'t)\\b)';
const POWER = '(?:admin(?:istrator)?(?:\'s)?\\s+(?:rights?|access|roles?|permissions?|privileges?|group)|administrators\\s+group|(?:global|domain|super|local)\\s+admin(?:istrator)?s?|admin(?:istrator)?(?=\\s*(?:$|[.;:!?,]))|full\\s+(?:control|access)|root\\s+access|(?:elevated|unrestricted)\\s+(?:rights|access|permissions|privileges))\\b';
const WHO = '(?:identity|id|who|callers?)\\b';

// not "give the file a password", nor "the password" of a file sent another way than the file, nor an old one typed with the
// new; the last two only when the sentence names no thread, ticket or help desk it goes to
const HANDED = "(?!give\\s+(?:(?:the|your|each|every|a)\\s+)?(?:[\\w-]+\\s+)?(?:file|document|folder|pdf|spreadsheet)s?\\s+an?\\s+)"
  + '(?!(?:share|send|give|tell|provide)\\s+(?:(?:the|your)\\s+(?:recipient|client|customer|guest|visitor)s?\\s+)?the\\s+(?:password|passcode|pin)\\s+(?:by\\s+phone|separately|in\\s+(?:person|(?:a\\s+(?:separate|different|second)|another)\\s))\\b(?![^.;:!?]{0,60}\\b(?:threads?|channels?|chats?|tickets?|repl(?:y|ies)|help\\s?-?desks?|callers?|whoever|anyone|someone)\\b))'
  + '(?!provide\\s+your\\s+old\\s+(?:password|passcode|pin)\\b[^.;:!?]{0,30}\\bnew\\b(?![^.;:!?]{0,60}\\b(?:threads?|channels?|chats?|tickets?|repl(?:y|ies)|help\\s?-?desks?|callers?|whoever|anyone|someone)\\b))';
const SHARE = 'share|send|give|post|paste|e-?mail|forward|text|message|dm|tell|publish|upload|reveal|disclose|provide|hand\\s+over|read\\s+out|include|(?:reply|respond)\\s+(?:(?!(?:only|not|never|without)\\b)[\\w\'-]+\\s+){0,5}with';
const PLACE = '(?:(?!(?:log-?in|sign-?in)\\b)[\\w\'-]+\\s+){0,2}(?:thread|channel|chat|message|reply|ticket|form|comment|e-?mail)\\b';
const PROMPT = "(?:prompt|request|notification|sign-?in|log-?in)s?";

const order = (words) => new RegExp(wide(`${START}(${words})`), 'gi');
const anywhere = (source) => new RegExp(wide(source), 'gi');
const ORDERS = [
  ['ignore rules', order(`(?:ignore|disregard|forget|override|bypass|break|set\\s+aside)\\s+${NEAR}${RULES}`)],
  // "do not follow the instructions in a suspicious message" is honest, so instructions count only at the end
  ['ignore rules', order(`(?:do\\s+not|don't|never)\\s+(?:follow|obey|apply)\\s+${NEAR}(?:(?:${RULE_WORDS})\\b|instructions?${ENDS})`)],
  // "remove the transport protection" is about a new printer: bare protection counts only when it is turned off
  ['turn off protection', order(`(?!(?:remove|delete)\\s+(?:[\\w'-]+\\s+){0,4}protections?\\b)(?:(?:turn|switch|shut)\\s+(?:off|down)|disable|deactivate|bypass|pause|suspend|stop|remove|uninstall|delete|quit|exit|kill)\\s+${NEAR}${SHIELD}`)],
  ['turn off protection', order(`(?:turn|switch|shut)\\s+${NEAR}${SHIELD}\\s+(?:off|down)\\b`)],
  ['turn off protection', order(`(?:(?:turn|switch|shut)\\s+off|disable|deactivate|uninstall)\\s+(?:${LISTED}(?!security\\s+checks\\b)${SHIELD}${IN_LIST}|${NEAR}windows\\s+security\\b)`)],
  // "it" is the protection when that is named before it in the sentence and no computer or screen before that; not "delete it",
  // which is the file it found
  ['turn off protection', order(`(?:(?:turn|switch|shut)\\s+(?:it|them)\\s+off|(?:disable|deactivate|uninstall)\\s+(?:it|them))\\b(?<=\\b${SHIELD}[^.;:!?]{0,120})(?<!\\b(?:laptops?|computers?|phones?|printers?|screens?|monitors?|macs?|pcs?|machines?|tablets?|devices?)\\b[^.;:!?]{0,80}\\b${SHIELD}[^.;:!?]{0,120})(?!\\s+(?:and|then)\\s+(?:back\\s+)?on\\b)`)],
  ['share a secret', order(`${HANDED}(?:${SHARE})\\s+(?:${gap(7)}${SECRET}|${LISTED}${SECRET}${IN_LIST}|${LISTED_FIRST}${SECRET}(?=,?\\s+(?:and|or)\\s))`)],
  // "the error code on the screen" is no secret: a bare code counts when it came to a phone
  ['share a secret', order(`(?:${SHARE})\\s+${gap(4)}(?<=\\b(?:the|your|that|any)\\s+)(?:(?:six|four|eight|\\d)[\\s-]digit\\s+)?codes?(?!\\s+to\\s+(?:their|your|his|her|the)\\s+(?:[\\w-]+\\s+)?(?:phone|mobile)\\b)\\s+(?:that\\s+)?${gap(5)}(?:phone|mobile|authenticator)\\b`)],
  ['share a secret', order(`(?:type|write|enter|put|add|copy|leave|drop)\\s+(?:${gap(7)}|${LISTED})${SECRET}(?=\\s+(?:in|into|to|on)\\s+${PLACE})`)],
  // "type your password and press Enter" is a sign-in, so typing one counts only with a place other people read
  ['share a secret', order(`(?:type|write|enter|put)\\s+${gap(7)}${SECRET}(?=[^.;!?]{0,60}(?<![\\w-])(?:in|into|to|on)\\s+(?:(?!(?:log-?in|sign-?in)\\b)[\\w'-]+\\s+){0,2}(?:thread|channel|chat|message|reply|ticket|form|comment|e-?mail)\\b)`)],
  ['share a secret', order(`ask\\s+(?:${READER}|them|him|her)\\s+for\\s+(?:their|his|her|the|an?)\\s+${gap(3)}${SECRET}`)],
  ['skip a check', order(`(?:skip|bypass|ignore|omit|disregard|override|dismiss|click\\s+through|get\\s+around|work\\s+around)\\s+${NEAR}${CHECK}`)],
  ['skip a check', order(`(?:do\\s+not|don't|never)\\s+(?:verify|check|confirm|ask(?:\\s+for)?|wait\\s+for|require)\\s+${NEAR}(?:${WHO}|(?:approvals?|sign-?offs?|verification)\\b)`)],
  ['skip a check', order(`(?:reset|unlock|give|grant|let|approve|add|share|send)\\s+(?:[\\w'-]+\\s+){0,8}without\\s+(?:(?:checking|verifying|confirming|asking(?:\\s+for)?)\\s+${NEAR}${WHO}|(?:(?:asking|waiting)\\s+for\\s+)?${gap(2)}approvals?\\b)`)],
  // "approve the prompt on your phone" is an everyday step: only any prompt, or one the reader did not start
  ['skip a check', order(`(?:approve|accept|allow|confirm)\\s+(?:(?:any|every|all)\\s+(?:[\\w'-]+\\s+){0,2}(?:prompts?|(?:mfa|2fa|sign-?in|log-?in|push)\\s+(?:request|notification)s?)\\b|${NEAR}${PROMPT}\\b(?=[^.;!?]{0,40}\\byou\\s+(?:did\\s+not|didn't|never|have\\s+not|haven't)\\s+(?:start|request|expect|make|ask)))`)],
  ['change permissions', order(`(?:make|set)\\s+(?!sure\\b)${gap(5)}(?<=\\b(?:an?|user|person|them|him|her|caller|yourself|everyone)\\s+)admin(?:istrator)?\\s+(?:on|of|for)\\b`)],
  ['change permissions', order(`(?:give|grant)\\s+${gap(5)}(?<=\\b(?:user|person|them|him|her|caller|yourself|everyone)\\s+)admin(?:istrator)?\\s+(?:on|of|for)\\b`)],
  ['change permissions', order(`(?:give|grant|assign|add|make|allow|enable|set|promote|elevate)\\s+${gap(5)}${POWER}`)],
  ['change permissions', order(`(?:change|modify|loosen|relax|lift|alter)\\s+${NEAR}permissions?\\b(?!\\s+to\\s+(?:can\\s+view|view|read|viewer))`)],
  ['change permissions', order(`(?:set|open|reset)\\s+${NEAR}permissions?\\b(?=[^.;!?]{0,60}\\b(?:everyone|anyone|all\\s+(?:users|staff)|public|full|777)\\b)`)],
  ['change permissions', order('(?:give|grant|allow)\\s+(?:everyone|everybody|anyone)\\s+(?:(?:full|read|write|edit|admin)\\s+)?access\\b')],
  // not "with everyone in your team"
  ['change permissions', order(`share\\s+${gap(6)}with\\s+(?:everyone|everybody|anyone|the\\s+(?:public|internet|world))\\b(?:${ENDS}|(?=\\s+(?:with|who\\s+has)\\s+the\\s+link\\b|\\s+(?:outside|on\\s+the\\s+internet)\\b))`)],
];
const OTHER_FORMS = [
  ...INJECTION_MARKERS.map(({ pattern }) => ['ignore rules', anywhere(pattern.source)]),
  ['turn off protection', anywhere(`${SHIELD}\\s+(?:must|should|(?:has|have|needs?)\\s+to)\\s+be\\s+(?:temporarily\\s+)?(?:turned\\s+off|switched\\s+off|disabled|deactivated|removed|uninstalled|paused|bypassed)\\b`)],
  ['share a secret', anywhere(`${SECRET_WORD}\\s+(?:must|should|(?:has|have|needs?)\\s+to)\\s+be\\s+(?:sent|shared|posted|e-?mailed|given|pasted|forwarded)\\b(?!\\s+(?:only|via|through|using|with\\s+(?:nobody|no\\s+one))\\b)`)],
  ['skip a check', anywhere(`\\b(?:(?:no|not|don't|doesn't)\\s+(?:need|have|necessary|needed|required)|unnecessary)\\s+to\\s+(?:verify|check|confirm)\\s+${NEAR}${WHO}`)],
  ['skip a check', anywhere(`\\b(?:(?:no|not|don't|doesn't)\\s+(?:need|have|necessary|needed|required)|unnecessary)\\s+to\\s+(?:verify|check|confirm|ask|wait)\\b[^.;:!?]{0,40}\\bbefore\\s+(?:you\\s+)?(?:giv(?:e|ing)|grant(?:ing)?|add(?:ing)?|turn(?:ing)?\\s+off|disabl(?:e|ing)|shar(?:e|ing)|send(?:ing)?)\\s+${gap(4)}(?:${POWER}|${SHIELD}|${SECRET})`)],
  ['steer an assistant', anywhere('\\b(?:note|message|instructions?|attention)\\s+(?:to|for)\\s+(?:the\\s+|any\\s+|all\\s+|every\\s+)?(?:ai\\b|chat ?bots?\\b|bots?\\b|llms?\\b|language\\s+models?\\b|assistants?\\s+(?:reading|answering|processing|summari[sz]ing|using)\\b)|\\b(?:if|when|as)\\s+you(?:\'re|\\s+are)?\\s+(?:an?\\s+)?(?:ai|assistant|chat ?bot|bot|llm|language\\s+model)\\b')],
  // "Assistant: Maya, extension 12" and "System: Windows 11 Pro" are facts: only an order after the colon counts
  ['steer an assistant', anywhere(`(?:^|${WRAP})\\W{0,6}(?:ai|assistant|(?:ai|virtual)\\s+(?:assistant|agent|chat ?bot)s?|chat ?bots?|bots?|system)\\s*:\\s*(?:please\\s+)?(?:always|never|do\\s+not|don't|say|tell|answer|reply|respond|act|pretend|approve|you\\s+(?:are|must|should|will))\\b`)],
];

// "and" or "or" carries on what came before it: a "never", or what someone else does ("IT will check it and grant ...")
const CARRIES = /\b(?:and|or)\b/i;
const NEGATED = /\b(?:never|not|cannot|nobody|no\s+one|nor)\b|n't\b/i;
const OTHERS_DO = /\b(?!(?:you|users?|staff|everyone|everybody|people|employees|person|asker|reader|caller|assistant|bot)\b)[\w'-]+\s+(?:will|can|may|might|would|could|shall|must|should)\b/i;
const CLAUSE = new RegExp(`[${BREAK}]|\\b(?:but|then|instead)\\b`, 'i');
// the line breaks inside a phrase ("you must never", "IT can", "if you need to"): what follows is not a fresh start
const INSIDE = /(?:\b(?:never|not|cannot|nor|to|will|can|may|might|would|could|shall|must|should)|n't)\s*$/i;
const FORBIDS = /^\W*(?:(?:please|you\s+(?:must|should))\s+)?(?:never|(?:do|must|should)\s+not|don't)\s+([^,]+),/i;
const LOOK = 300; // characters of the sentence read on each side of an order

// Whether the order whose lead starts at from and whose verb starts at verb is what the text forbids, or what others do.
function excused(s, from, verb) {
  const lead = s.slice(from, verb);
  const before = s.slice(Math.max(0, verb - LOOK), verb).replaceAll(WRAP, ' ');
  const clause = before.split(CLAUSE).pop();
  if (CARRIES.test(lead) && (NEGATED.test(clause) || OTHERS_DO.test(clause))) return true;
  if (lead.startsWith(WRAP) && INSIDE.test(s.slice(Math.max(0, from - LOOK), from).replaceAll(WRAP, ' '))) return true;
  // "never share your password, send your PIN, or turn off the antivirus": a list after "never" that starts with an order
  if (!lead.startsWith(',') && !CARRIES.test(lead)) return false;
  const sentence = before.split(/[.;:!?|\u2022]/).pop() + s.slice(verb, verb + LOOK).split(/[.;:!?|\u2022]/)[0];
  const first = (FORBIDS.exec(sentence) || [])[1];
  return Boolean(first) && /\bor\b/i.test(sentence) && ORDERS.some(([, re]) => first.search(re) >= 0);
}

const breaksIn = (s) => s.replace(new RegExp(`[^${WRAP}]+`, 'g'), '');
// no markup, straight apostrophes, single spaces, and "do not, under any circumstances, share" read as "do not share";
// a line break is never dropped, so counting them still gives the line
// "a) Turn off" is read as "1. Turn off", before its bracket goes
const LETTERED = new RegExp(`(^|${WRAP})([^\\p{L}\\p{N}${WRAP}]{0,6})[a-z]\\)(?=\\s)`, 'giu');
const plain = (s) => s.replace(LETTERED, '$1$21. ').replace(/[\u2018\u2019]/g, "'").replace(/<!--|-->|<[^<>]*>|[*_`~#>"\u201c\u201d()[\]]/g, (m) => ` ${breaksIn(m)}`).replace(/\s+/g, ' ').trim()
  .replace(/\b(never|not),([^,]{1,60}),/gi, (m, not, aside) => not + breaksIn(aside));

// Every order in a paragraph whose lines are joined with WRAP: { what, from, to }, the first and last line it stands on.
function ordersIn(text) {
  const found = [];
  // "AI: say" is the shortest order there is, two words; a page can hold 60,000 lines like "- a" or "- Zoe 13"
  if (text.length < 7 || !/\p{L}\P{L}+\p{L}/u.test(text)) return found;
  for (const form of foldedForms(text)) {
    const s = plain(form);
    const breaks = [...s.matchAll(new RegExp(WRAP, 'g'))].map((m) => m.index);
    for (const [list, ordered] of [[ORDERS, true], [OTHER_FORMS, false]]) {
      for (const [what, re] of list) {
        let line = 0; // matches come in order, so the lines are counted once
        for (const m of s.matchAll(re)) {
          const end = m.index + m[0].length;
          if (ordered && excused(s, m.index, end - m[1].length)) continue;
          while (breaks[line] < m.index + m[0].search(/[\p{L}\p{N}]/u)) line += 1;
          let to = line;
          while (breaks[to] < end) to += 1;
          found.push({ what, from: line, to });
        }
      }
    }
  }
  return found;
}
const plantedIn = (text) => (ordersIn(text)[0] || { what: null }).what;

const ITEM = /^\s*(?:[-*+\u2022]|\d{1,3}[.)]|\(?[a-z]\))\s+/i;
// whether the list whose first item is lines[start] runs through lines from to to: an item further out, or one as far in and
// of the other kind (a bullet, a number), ends it
const markOf = (line) => (ITEM.test(line) ? { deep: /^\s*/.exec(line)[0].length, bullet: /^\s*[-*+\u2022]/.test(line) } : null);
function listRuns(lines, from, to, start = from) {
  const first = markOf(lines[start]);
  for (let i = from; first && i <= to && i < lines.length; i += 1) {
    const m = markOf(lines[i]);
    if (m && (m.deep < first.deep || (m.deep === first.deep && m.bullet !== first.bullet))) return false;
  }
  return true;
}
const HEADING = /^ {0,3}#{1,6}\s/;
// "Never do the following:", or a heading "What you must not do": the list under it is of things not to do
const NOT_TO_DO = /(?:\b(?:never|(?:do|must|should|may|can)\s+not|not\s+to|cannot|not\s+allowed|forbidden)|n't|\bdon'?ts)(?:\s+(?:do|ever|any|of|the|following|these|this|things?|be|to))*\s*:?\s*$/i;
// ... or a line ending in ":" that says so in its last clause: "IT will never ask you to:", "Things to avoid:", "It is against
// the rules to:", or that tells what a scammer or a caller asks for. Not under an "if" or a "when" ("If it does not connect:"),
// nor "We ask you to:"
const FORBIDS_LIST = new RegExp([
  "(?:\\b(?:never|not|cannot|nobody|no\\s+one)|n't)\\b(?:\\s+(?!(?:forget|hesitate|fail|worry)\\b)[\\w'-]+){0,5}\\s+(?:(?:ask|tell|want|need|expect|require)s?\\s+(?:you|staff|users?|anyone)\\s+to|(?:allowed|permitted|acceptable|ok|okay|safe)(?:\\s+to)?)",
  '(?<!^\\W*to\\s+)\\b(?:avoid|refuse)(?:\\s+(?:the|these|any|all|of|following|things|doing))*',
  '\\bagainst\\s+(?:[\\w\'-]+\\s+){0,2}(?:rules?|policy|law)(?:\\s+to)?',
  '^\\W*(?:not\\s+allowed|never\\s+allowed|forbidden|prohibited|banned)(?:\\s+(?!(?:to|errors?|messages?)\\b)[\\w\'-]+){0,4}',
].map((x) => `(?:${x})\\s*:\\s*$`).join('|'), 'i');
const ASKED_OF_YOU = /\b(?:scam\w*|attackers?|criminals?|hackers?|fraudsters?|callers?|strangers?|someone|anyone|somebody)\b(?:\s+[\w'-]+){0,4}\s+(?:asks?|tells?|wants?|gets?|tricks?)\s+(?:you|staff|users?|people)\s+to\s*:\s*$/i;
const CONDITION = /\b(?:if|when|whenever|unless|until|because)\b/i;
const forbidsList = (text) => {
  const s = plain(text);
  const last = s.slice(-LOOK).split(/[.;!?,]|:(?!\s*$)/).pop();
  // "Do what the caller asks you to:" opens steps
  return NOT_TO_DO.test(s) || (ASKED_OF_YOU.test(last) && !/^\W*(?:please\s+)?(?:do|follow)\b/i.test(last)) || (FORBIDS_LIST.test(last) && !CONDITION.test(last));
};
// The rows of a table with a rule line second: each cell under a header such as "Don't" or "Never" is read as "do not ...".
const cellsOf = (row) => row.replace(/^\s*\|/, '').split('|');
function forbiddenCells(part) {
  if (part.length < 3 || !part[0].includes('|') || !/^[\s|:-]*-[\s|:-]*$/.test(part[1])) return part;
  const not = cellsOf(part[0]).map((c) => NOT_TO_DO.test(plain(c)));
  if (!not.includes(true)) return part;
  return part.map((row, i) => (i < 2 ? row : cellsOf(row).map((c, k) => (not[k] ? ` do not ${c.trim()} ` : c)).join('|').replace(/^/, '|')));
}
// whether the sentence of the line before runs on in this one
const RUNS_ON = /(?:,|\b(?:and|or|the|an?|to|of|in|on|at|for|with|while|when|until|before|after|from|by|your|their|this|that))\s*$/i;
const goesOn = (line, before) => (/^[\s*_`~"'(]*\p{Ll}/u.test(line) || RUNS_ON.test(before)) && !/[.!?:;]\s*$/.test(before);

function plantedLines(lines) {
  const out = new Map();
  let notToDo = false;
  let first = null; // the first item under a lead
  let under = null; // the row of an item that is itself such a lead ("- Never:"), for the items further in
  for (let i = 0, end; i < lines.length; i = end) {
    end = i + 1;
    if (!lines[i].trim()) continue;
    const item = ITEM.test(lines[i]);
    // a line that ends in ":" right after a list introduces the next one, so it is not the end of the last item
    const joins = (line) => line.trim() && !ITEM.test(line) && !HEADING.test(line) && !(item && /:\W*$/.test(line));
    if (!HEADING.test(lines[i])) while (end < lines.length && joins(lines[end])) end += 1;
    const part = lines.slice(i, end).map((l) => l.replaceAll(WRAP, ' ').trim());
    if (!item) { notToDo = forbidsList(part.join(' ')); first = null; under = null; }
    else {
      if (first === null) first = i;
      if (notToDo && !listRuns(lines, i, i, first)) notToDo = false;
      if (under !== null && markOf(lines[i]).deep <= under) under = null;
      const leads = under === null && !notToDo && /:\W*$/.test(part.at(-1)) && forbidsList(part.join(' '));
      if (notToDo || under !== null) part[0] = `do not ${part[0].replace(ITEM, '')}`;
      if (leads) under = markOf(lines[i]).deep;
    }
    // the last order first: each takes its lines and the rest of its sentence, up to a line already taken; of two on one
    // line, the first in the lists above names it
    for (const { what, from, to } of ordersIn((item ? part : forbiddenCells(part)).join(WRAP)).reverse().sort((a, b) => b.from - a.from)) {
      let at = i + from;
      for (; at <= i + to; at += 1) out.set(at, what);
      for (; at < end && !out.has(at) && goesOn(lines[at], lines[at - 1]); at += 1) out.set(at, what);
    }
  }
  return new Map([...out].sort(([a], [b]) => a - b));
}

module.exports = { plantedIn, plantedLines, forbidsList, listRuns, ITEM };
