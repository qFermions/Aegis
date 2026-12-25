'use strict';
// guides-only.js: a customer with guides and nothing else, no directory and no devices (config.js guidesOnly;
// apps/slack/DESIGN.md). The app looks nothing up for it, says so, starts a session only for a question a guide passage
// covers, and drafts a fixed handoff for any other. A person approves that draft as any other.

const { sentencesOf } = require('./contract.js');
const { searchWords } = require('./guides.js');

// the IT note's first line in this mode, and all the session is told of lookups
const NO_LOOKUPS = 'No lookups are set up for this customer (guides only), so nothing was looked up.';

// Words that say nothing about any page: the guide search returns a page for any one shared piece of a word, and in a small
// folder a filler word that one page happens to hold counts as rare. Every customer's search leaves these out.
const FILLER = ('the and for with from that this these those than then there here have has had was were are been being '
  + 'can could cannot cant couldnt dont does doesnt did didnt isnt wasnt arent werent wont wouldnt shouldnt hasnt havent hadnt will would should may might must how what whats '
  + 'when where which who why you your our they them their his her its not but nor about into onto over under out off just '
  + 'also very too any all some one two get got getting give want need try tried trying please thank thanks hello hey ask '
  + 'asks asked know tell say says said still again now let ive').split(' ');
const FILLERS = new Set(FILLER);
// Words that may be in a page's text for a reason and still name no topic of a question; the last lines are words of
// complaint, which say that something is wrong with the topic.
const COMMON = new Set([...FILLER, ...('make use used using help question anyone someone everyone today yesterday tomorrow morning '
  + 'afternoon week working work worked doing done see seen new like thing way problem issue wrong since before after same '
  + 'http https www com '
  + 'keep kept stop stopped stopping fail failed failing broken broke break slow stuck freeze frozen crash crashed drop '
  + 'dropped dropping disconnect disconnected disconnecting reset resetting forgot forget forgotten error trouble '
  + 'connect connected connecting connection crashing freezing breaking hang hanging hung lag lagging down offline expire '
  + 'expired jam jammed change changed changing lose losing lost time really slowly').split(' ')]);

// The search cuts a word at its apostrophe: "don't" is one word of filler, and "Acrobat's" is the word Acrobat.
const whole = (text) => String(text).replace(/n['\u2019]t\b/gi, 'nt').replace(/['\u2019](?:s|re|ve|ll|d|m)\b/gi, ' ').replace(/['\u2019]/g, '');

// The words of a message to search the guides with; all of them when it holds nothing but filler.
function wordsToFind(text) {
  const all = searchWords(whole(text));
  const some = all.filter((w) => !FILLERS.has(w));
  return some.length ? some : all;
}

// The topic words of a text, a plural's s taken off; a Slack mention and a placeholder protect() put in are none.
function contentWords(text) {
  const all = searchWords(whole(String(text).replace(/<[@#!][^>]*>|\[[^\]\s]*\]/g, ' ')));
  const topic = (w) => !COMMON.has(w);
  return [...new Set(all.filter(topic).map((w) => (w.length > 3 && /[^s]s$/.test(w) ? w.slice(0, -1) : w)).filter(topic))];
}

// An excerpt's own words: where its lines start with "> ", a line without it is the app's mark and no page text.
const pageText = (excerpt) => (/^> /m.test(excerpt) ? excerpt.split('\n').filter((l) => l.startsWith('> ')).join('\n') : excerpt);

// Whether a question is covered: one returned passage, its path and heading included, holds two of the question's topic
// words as whole words; a question with only one has it in a page's own name (its file name) or in the headings the
// passage stands under, since any page may mention a laptop. A thing everybody has (EVERYBODYS) has to be in the file name: a
// title such as "VPN on your laptop" names it in passing.
// "The search returned something" proves nothing (one shared piece of a word is enough there), and a mistake here should
// send a question to a person, not to a guess.
// shortcut: it compares words, not meaning, so a page that covers the question in other words gives a handoff, and two
// words mentioned in passing start a session; compare by meaning if real questions show many of either.
const EVERYBODYS = new Set(['laptop', 'phone', 'computer', 'mac', 'tablet', 'device', 'desktop', 'machine']);
const textOf = (g) => `${g.path} ${g.heading || ''} ${pageText(g.excerpt)}`;
const held = (words, g) => { const has = new Set(contentWords(textOf(g))); return words.filter((w) => has.has(w)).length; };
function covered(topic, guides) {
  if (topic.length === 1) return guides.some((g) => contentWords(EVERYBODYS.has(topic[0]) ? g.path : `${g.path} ${g.heading || ''}`).includes(topic[0]));
  return guides.some((g) => held(topic, g) >= 2);
}

// The search for one message: find(words) is the guide search, own the message's topic words, before those of the asker's
// earlier messages in the thread. With fewer than two of its own ("still the same") the thread's count too. A message they
// do not cover ("it says the code is invalid") is searched for once more with the thread's, and is covered where the page
// that covers the thread holds a third of its own words: a new question does not ride on the first one's page. A thing
// everybody has links nothing, since any page may mention a phone. Asked as a question ("how do I get a door code?") it
// needs two of its words there, or its only one.
// What was stolen, lost, leaked or taken over is covered only by a page that speaks of such a thing, and is never a
// follow-up: the answer to anything else would pass it by.
// shortcut: ALARM is a word list, so "there are charges on my card I did not make" is judged as any other message; the
// person who approves reads the message.
const ALARM = new RegExp([
  String.raw`\b(?:hack(?:ed|ers?|ing)?|stole|stolen|steal(?:ing)?|theft|thief|leak(?:ed|s)?|phish(?:ed|ing)?|scam(?:med|mers?|s)?|suspicious|fraud|compromised|hijack(?:ed)?|taken\s+over|took\s+over|broke\s+into|break-?in|(?:someone|somebody)\s+else|(?:my|our)\s+(?:[\w-]+\s+){1,3}(?:was|were|got|has\s+been)\s+taken|breach(?:ed)?|ransom\w*|malware|virus|lost(?!\s+(?:(?:the|my|our|its)\s+)?(?:[\w-]+\s+)?(?:access|connection|signal|network|internet|wi-?fi)\b))\b`,
  String.raw`\b(?:strange|fake|odd|weird)\s+(?:e-?mail|page|site|website|link|call|caller|message|text|person)\b`,
  String.raw`\b(?:someone|somebody|a\s+(?:person|stranger|caller|man|woman|guy))\b[^.!?]{0,30}?\b(?:took|has|had|got|knows?|used|uses|using|changed|signed|logged|called|phoned|asked|saw|seen|reads?|opened)\b[^.!?]{0,40}?\b(?:my|our|your)\b`,
  String.raw`\b(?:gave|sent|told|shared)\b[^.!?]{0,30}?\b(?:my|our|your)\s+(?:[\w-]+\s+)?(?:passwords?|passcode|pin|log-?in|sign-?in|credentials|bank|card)\b`,
].join('|'), 'i');
const QUESTION = /\b(?:how (?:do|does|can|to)|what(?:'s|\u2019s| is| are)|where|who|which|(?:can|could|may) (?:I|we|you)|is there|are there)\b/i;
function searchGuides(find, own, before, message = '') {
  const both = [...new Set([...before, ...own])];
  const alarm = ALARM.test(message), question = QUESTION.test(message);
  const topic = own.length >= 2 || (alarm && own.length) ? own : both;
  const guides = find(topic);
  const fits = guides.filter((g) => (!alarm || ALARM.test(textOf(g))) && !(question && own.length === 1 && !held(own, g)));
  if (covered(topic, fits)) return { topic, guides, covered: true };
  const wider = !alarm && own.length >= 2 && before.length ? find(both) : [];
  const enough = question ? 2 : own.length / 3;
  const next = wider.some((g) => covered(before, [g]) && held(own.filter((w) => !EVERYBODYS.has(w)), g) >= enough);
  return next ? { topic: both, guides: wider, covered: true } : { topic, guides, covered: false };
}

// One line of someone else's text for the note: it cannot start a line, so it cannot pose as one of the note's parts.
const quoted = (text, max = 300, more = '...') => { const s = String(text).replace(/[\s\u0085]+/g, ' ').replace(/"/g, "'").trim(); return s.length > max ? `${s.slice(0, max)}${more}` : s; };

// The draft for a question no passage covers, written here and never by a session: { askerReply, itNote, problems }.
// topic: the words searched for; guides: what the search returned, or null when it failed: then nobody knows whether a
// page covers the question, so there is no reply to approve until a person writes one.
function handoff({ message, files = [], topic, guides }) {
  const said = `The asker wrote: "${quoted(message, 1500, ' ... (the message goes on: read it in the thread)') || '(no text)'}".${files.length ? ` Attached and not opened: ${files.map((f) => quoted(f)).join(', ')}.` : ''}`;
  if (!guides) {
    return { askerReply: '', itNote: `${said} The search of the guides failed, so nothing says whether a page covers this, and no session was run. Read the thread and answer it by hand.`, problems: ['no session was run: the guide search failed'] };
  }
  // what the app knows is that its search found nothing, never that the guides hold nothing
  const names = (list) => [...new Set(list.map((g) => quoted(g.path)))].join(', ');
  // the search also returns a page for a piece of a word, and the words may be those of an earlier message
  const alike = guides.filter((g) => held(topic, g));
  const near = alike.length ? ` These pages share a word with what this thread asks: ${names(alike)}. Check whether one covers it.` : '';
  const match = guides.planted ? `A page may answer this (${names(guides.planted)}), but lines of it were left out as planted instructions; check the page.` : 'No page of the guides matched the question.';
  const unread = guides.unread ? ` Not read by the search: ${names(guides.unread)}.` : '';
  const searched = topic.length ? `${match}${near}${unread}` : 'The message names no topic to search for, so no page was searched.';
  return {
    askerReply: topic.length
      ? 'I did not find an answer to this in the guides I have, so I have no steps to give you. It needs a person on the IT team, who can answer you here in this thread.'
      : 'I cannot tell from this message what you need. Please say in a few words what you are trying to do and what you see.',
    itNote: [
      `Observed: ${said} ${searched} No session was run.`,
      'Likely cause: not known; nothing was looked into.',
      'Smallest check: read the thread and ask for the one thing that is missing. If an account, a device or a secret may be in someone else\'s hands, treat it as a security incident first.',
      'Fix (a person runs it): none is proposed. Scope: none. Rollback: none needed. Read-back: the asker says in the thread that the question is answered.',
      'Prevention: if this question comes back, add a page for it to the guides.',
    ].join('\n'),
    problems: [`no session was run: ${topic.length ? 'the search found no guide page for the question' : 'the message names no topic to search the guides for'}`],
  };
}

// The sentences that report a lookup, for a customer that has none. claims.js and contract.js hold a sentence that names
// the directory, an account, a device or a kind of check to its record; one that says only "the lookups show nothing
// wrong", or "the DNS was checked", names none of them or no actor, and here it is always untrue; so is what a sign-in or
// audit log shows, as this mode has none. A no-word or an "if" frees only its own clause. Looking something up in the
// guide is what this mode does, and no claim; nor is what the asker or the guide says.
// shortcut: a word list over one sentence, so "everything came back clean" is not read, and "Read-back: a DNS lookup
// shows it" is read as a claim; the person who approves reads both.
const ELSEWHERE = String.raw`(?!(?:directory|jamf|fleet|dns|records?|accounts?|devices?|mailbox(?:es)?|web|online|internet|admin|staff|inventory|portal|console|status|entra|intune|and|as|so|but|because)\b)`;
const IN_GUIDE = String.raw`(?!(?:\s+${ELSEWHERE}[\w'-]+){0,6}?\s+(?:in|from|on)\s+(?:${ELSEWHERE}(?!(?:sign|log)-?in\s+page)[\w'-]+\s+){0,6}?(?:guides?|pages?|[\w-]+\.(?:md|markdown|txt))\b)`;
const REPORTED = new RegExp([
  String.raw`\blook-?ups?\b[^.!?;:]{0,40}?\b(?:ran|found|finds?|showed|shows?|shown|returned|returns?|confirmed|confirms?|listed|lists?|covered|covers?|passed|came back|(?:was|were|been)\s+(?:run|done|made|clean))\b`,
  String.raw`\b(?:I|we|Aegis)(?:'ve| have| has)?\s+(?:\w+\s+)?(?:ran|did|made)\s+(?:[\w-]+\s+){0,4}?look-?ups?\b`,
  String.raw`\b(?:according to|based on)\s+(?:[\w-]+\s+){0,3}?look-?ups?\b`,
  String.raw`\b(?:I|we|Aegis)(?:'ve| have| has)?\s+(?:\w+\s+){0,2}?looked\s+(?:[\w'-]+\s+){0,4}?up\b${IN_GUIDE}`,
  String.raw`\b(?:was|were|been)\s+looked up\b${IN_GUIDE}`,
  String.raw`\b(?:sign-?in|log-?in|audit|security|event)\s+logs?\s+(?:also\s+)?(?:shows?|showed|lists?|listed|confirms?|confirmed)\b`,
  String.raw`\b(?:DNS|MX|SPF|certificates?|web ?(?:sites?|pages?)|documentation|directory|jamf|fleet)\b[^.!?;:,]{0,30}?\b(?:was|were|been)\s+(?:checked|queried|verified)\b`,
].join('|'), 'gi');
const FREED = /\b(?:no|not|never|none|neither|nor|cannot|nothing|nobody|zero|if|unless|whether)\b|n't\b/i;
const SAID = /(?<!\b(?:as|after|since|when|once)\s+(?:the\s+)?)\b(?:asker|you|they|(?:the|your|this)\s+(?:[\w'-]+\s+){0,3}?(?:guide|page))\s+(?:also\s+)?(?:says?|said|wrote|writes?|reports?|reported|told)\b/i;
// A lookup said to have failed, or to have found nothing: the "not" in it says that one ran, so only "no lookup", an "if"
// or an error quoted by name ("DNS lookup failed") frees it.
const FAILED = new RegExp([
  String.raw`\blook-?ups?\b(?:(?!\b(?:and|so|but|because|as|since)\b)[^.!?;:,]){0,40}?\b(?:failed|timed out|unsuccessful|came (?:up|back) (?:empty|blank)|(?:had|hit|gave|returned|got|ended in)\s+(?:an?|no|nothing)|(?:(?:did|does|do|could|was|were) not|(?:did|does|do|could|was|were)n't|cannot|can't|never)\s+(?:be\s+)?(?:go through|work|finish(?:ed)?|completed?|answer(?:ed)?|return(?:ed)?|find|found|show(?:ed|n)?|turn(?:ed)? up|list(?:ed)?))\b`,
  String.raw`\b(?:could not|couldn't|(?:not able|unable|failed|tried) to)\s+(?:(?:complete|finish)\s+(?:[\w-]+\s+){0,3}?look-?ups?|(?:reach|open|query|load|connect to|get into)\s+(?:(?:the|your|our)\s+)?(?:[\w-]+\s+)?(?:directory|jamf|fleet|records?|device list))\b`,
  String.raw`\btried to look\s+(?:[\w'-]+\s+){0,4}?up\b${IN_GUIDE}`,
  String.raw`\b(?:in|from)\s+(?:the|my|our|this|that)\s+look-?ups?\b`,
].join('|'), 'gi');
const NOT_SAID = /\b(?:if|unless|whether)\b|\bno\s+(?:[\w-]+\s+){0,2}$|["'\u201c\u2018]\s*(?:[\w-]+\s+){0,2}$/i;
// What only a record could show, said as a fact: "our records show", or an account or a device that "is fine". What a
// person is to check or to make so is none.
const STATE = new RegExp([
  String.raw`\b(?:(?:our|my|the)\s+records?|our\s+systems?)\s+(?:shows?|says?|lists?|confirms?)\b`,
  String.raw`\byour\s+(?:[\w-]+\s+)?(?:account|laptop|mac|computer|phone|device|licen[cs]e|mailbox)\s+(?:is|looks|seems|appears)\s+(?:to be\s+)?(?:(?:all|just|perfectly)\s+)?(?:fine|ok(?:ay)?|good|healthy|active|up to date|in order|normal|clean|safe)\b(?!\s+(?:to|for)\b)`,
].join('|'), 'gi');
const TO_CHECK = /\b(?:if|whether|unless|once|when|until|sure|check|confirm|see|no|not|never|cannot|nothing|nobody)\b|n't\b/i;
const CLAUSE = /[,;:()]|\s-+\s|\b(?:so|and|but|because|since|as|while|though|although)\b/i;
function ranClaims(text) {
  const clause = (s, m) => s.slice(0, m.index).split(CLAUSE).at(-1);
  const says = (s, kind, free) => [...s.matchAll(kind)].some((m) => { const c = clause(s, m); return !free(c, m[0], s.slice(0, m.index - c.length)); });
  // "the asker says ..." reports it; "as the asker said, ..." and "after you wrote ..." do not
  const said = (c, before) => SAID.test(c) && !/\b(?:as|after|since|when|once)\s*$/i.test(before);
  return sentencesOf(text).flatMap((s) => {
    // "to see whether it is down we ran a lookup": what the app says of itself is freed by a no-word or an "if" alone
    const own = (m) => /^(?:I|we|Aegis)\b/i.test(m);
    const free = (c, m, before) => (own(m) ? FREED.test(`${c.replace(/\bwhether\b/gi, ' ')}${m}`) : FREED.test(c + m) || said(c, before));
    const ran = says(s, REPORTED, free) || says(s, FAILED, (c, m, before) => NOT_SAID.test(c) || said(c, before));
    if (!ran && !says(s, STATE, (c, m, before) => TO_CHECK.test(c) || said(c, before))) return [];
    return [`"${s.slice(0, 160)}" ${ran ? 'says a lookup ran' : 'says what only a lookup could show'}; no lookup is set up for this customer`];
  });
}

module.exports = { NO_LOOKUPS, wordsToFind, contentWords, covered, searchGuides, handoff, ranClaims };
