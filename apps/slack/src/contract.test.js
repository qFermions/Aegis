'use strict';
require('../../../scripts/adapters/socket-tripwire.js');
// contract.test.js: the reply contract's checks (batch 16, task 18; docs/aegis/slack/reply-contract.md, src/contract.js).
// Each test name starts with the letter of its check. Each new check's test names the wrong implementation it catches.
// Run: node --test apps/slack/src/contract.test.js

const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');

const { replyChecks, itNoteOf, itNoteChecks, outboxChecks, guideClaimProblems, SLACK_REQUEST } = require('./contract.js');
const { replyProblems } = require('../../../scripts/demo/senior-rules.js');
const { Outbox } = require('./outbox.js');

// A lookup log entry as lookups.js writes one; a session tool call as backends.parseStream reads one.
const entry = (kind, { ok = true, found = true } = {}) => ({ kind, query: 'Q0001', ok, found: ok ? found : null, summary: `${kind} read` });
const DIR = entry('directory');
const DIR_NONE = entry('directory', { found: false });
const JAMF = entry('jamf');
const FLEET = entry('fleet');
const call = (name, error = false) => ({ tool: `mcp__aegis-tools__${name}`, error });
const GUIDES = [{ path: 'guides/wifi.md', excerpt: 'Guests use the guest network with a voucher from reception.' }];
const ASKED = 'The printer on our floor prints nothing since lunch. I restarted my laptop already.';

// 107 words: the answer first, what was checked (the directory), the asker's step confirmed, confirmed kept from not
// confirmed, one ask, who is next and what to do meanwhile, no time.
const GOOD = [
  'Your printer is not broken: its queue is stuck on one large job, so nothing behind it prints. Restarting your laptop was a sensible first step, and it rules out the laptop, because the same job is stuck for everyone on your floor.',
  '',
  'I looked up your account in the directory and it is set up normally, so this is not an access problem. I have not confirmed yet what made the job stick.',
  '',
  'Can you tell me the name of the file you printed first? A technician picks this up next and will clear the queue. Meanwhile, you can print to the printer by the lifts.',
].join('\n');
const ctx = (over = {}) => ({ asked: ASKED, setup: '', log: [DIR], guides: [], toolCalls: [], ...over });
const only = (result, letter) => Object.entries(result).filter(([k, v]) => k !== letter && v.length).map(([k]) => k);

test('(all) the good reply passes every check', () => {
  const r = replyChecks(GOOD, ctx());
  assert.deepEqual(r, { a: [], b: [], c: [], d: [], e: [], other: [] });
});

// ── reused checks: a known-bad reply lands under its own letter ─────────────────────────────────
test('(a) reused: a reply over 150 words lands under a, and nowhere else', () => {
  const r = replyChecks(`${GOOD} ${'This sentence only adds words to the reply. '.repeat(8).trim()}`, ctx());
  assert.equal(r.a.length, 1, JSON.stringify(r));
  assert.match(r.a[0], /words, more than 150/);
  assert.deepEqual(only(r, 'a'), []);
});

test('(b) reused: a heading, a list marker and bold text each land under b', () => {
  for (const bad of [`## Your printer\n${GOOD}`, GOOD.replace('\n\nCan you tell me', '\n\n- Can you tell me'), GOOD.replace('not broken', '**not broken**')]) {
    const r = replyChecks(bad, ctx());
    assert.equal(r.b.length, 1, JSON.stringify(r));
    assert.deepEqual(only(r, 'b'), [], JSON.stringify(r));
  }
});

test('(e) reused: a time CLOCKS knows lands under e, unless the asker or the company setup gave it', () => {
  const bad = GOOD.replace('A technician picks this up next', 'A technician picks this up by Friday');
  assert.match(replyChecks(bad, ctx()).e.join(), /by friday/);
  assert.deepEqual(replyChecks(bad, ctx({ asked: `${ASKED} Can it be fixed by Friday?` })).e, []);
  assert.deepEqual(replyChecks(bad, ctx({ setup: 'Printer tickets are answered by Friday of the week they come in.' })).e, []);
});

test('(other) reused: a portal path, a placeholder, a done claim and a stock line land under other, never under a to e', () => {
  for (const [bad, why] of [
    [GOOD.replace('Meanwhile, you can print', 'Meanwhile, open the admin center and print'), /portal path/],
    [GOOD.replace('Your printer', '[FIRST_NAME], your printer'), /placeholder/],
    [GOOD.replace('A technician picks this up next and will clear the queue.', 'I have reset the queue for you.'), /change is done/],
    [GOOD.replace('Your printer is not broken:', 'Based on what you wrote, your printer is not broken:'), /stock line/],
  ]) {
    const r = replyChecks(bad, ctx());
    assert.ok(r.other.some((p) => why.test(p)), JSON.stringify(r));
    assert.deepEqual(['a', 'b', 'c', 'd', 'e'].filter((k) => r[k].length), [], JSON.stringify(r));
  }
});

// ── (c) at most one ask ─────────────────────────────────────────────────────────────────────────
// Catches: a check that counts question marks only (the request sentence has none), one that counts a sentence twice when
// it both asks and requests, and one that counts a question mark inside quoted error text.
test('(c) new: two asks fail, whether both are questions or one is a request with no question mark', () => {
  const twoQuestions = GOOD.replace('Meanwhile, you can print', 'Did anyone else print a large file? Meanwhile, you can print');
  assert.equal(replyChecks(twoQuestions, ctx()).c.length, 1);
  const questionAndRequest = GOOD.replace('Meanwhile, you can print to the printer by the lifts.', 'Please send a photo of the printer screen as well.');
  const r = replyChecks(questionAndRequest, ctx());
  assert.equal(r.c.length, 1, JSON.stringify(r));
  assert.match(r.c[0], /2 asks/);
  const letMeKnow = GOOD.replace('Can you tell me the name of the file you printed first?', 'Let me know the name of the file you printed first. Tell me too whether it was a PDF.');
  assert.match(replyChecks(letMeKnow, ctx()).c.join(), /2 asks/);
});

test('(c) new: one ask passes, a question in quoted text or code is not an ask, and a sentence that asks twice counts once', () => {
  assert.deepEqual(replyChecks(GOOD, ctx()).c, []);
  const quoted = GOOD.replace('Your printer is not broken:', 'Your screen shows "Why is my job still waiting?" Your printer is not broken:');
  assert.deepEqual(replyChecks(quoted, ctx()).c, []);
  const code = GOOD.replace('Your printer is not broken:', 'The queue reads `job 1 waiting?` Your printer is not broken:');
  assert.deepEqual(replyChecks(code, ctx()).c, []);
  const both = GOOD.replace('Can you tell me the name of the file you printed first?', 'Can you send me the name of the file you printed first?');
  assert.deepEqual(replyChecks(both, ctx()).c, []);
  const none = GOOD.replace('Can you tell me the name of the file you printed first? ', '');
  assert.deepEqual(replyChecks(none, ctx()).c, []);
});

// ── (d1) every claimed lookup matches the turn's whole audit ───────────────────────────────────
// Catches: reading-claims.js alone (replyProblems' own verdict), which fails a true directory, device or company-guide
// claim; and a check that takes any ok entry for any claim, or a read that found nothing for a claimed state.
test('(d1) new: a true directory claim passes on an ok directory read; replyProblems alone fails it', () => {
  assert.deepEqual(replyChecks(GOOD, ctx()).d, []);
  assert.ok(replyProblems(GOOD, { ticket: ASKED }).some((p) => /names a check|says Aegis checked/.test(p)), 'the wrong implementation fails it');
  assert.equal(replyChecks(GOOD, ctx({ log: [] })).d.length >= 1, true);
  assert.equal(replyChecks(GOOD, ctx({ log: [entry('directory', { ok: false })] })).d.length >= 1, true);
});

test('(d1) new: a device claim needs an ok read of its own kind, and a claimed state needs a read that found the record', () => {
  const jamf = GOOD.replace('I looked up your account in the directory and it is set up normally, so this is not an access problem.', 'I checked your laptop\'s record in Jamf and your account in the directory, and both look normal.');
  assert.deepEqual(replyChecks(jamf, ctx({ log: [DIR, JAMF] })).d, []);
  assert.ok(replyChecks(jamf, ctx({ log: [DIR, FLEET] })).d.length >= 1, 'a Fleet read does not back a Jamf claim');
  assert.ok(replyChecks(jamf, ctx({ log: [DIR, entry('jamf', { ok: false })] })).d.length >= 1, 'a failed read backs nothing');
  const online = GOOD.replace('I looked up your account in the directory and it is set up normally, so this is not an access problem.', 'Fleet shows your laptop is online, and your account in the directory is active.');
  assert.deepEqual(replyChecks(online, ctx({ log: [DIR, FLEET] })).d, []);
  assert.ok(replyChecks(online, ctx({ log: [DIR, entry('fleet', { found: false })] })).d.length >= 1, 'a state from a read that found nothing');
});

test('(d1) new: a read that ran and found nothing backs a reply that says so, and no reply that claims a state from it', () => {
  const said = GOOD.replace('I looked up your account in the directory and it is set up normally, so this is not an access problem.', 'I looked you up in the directory and found no account for your Slack name.');
  assert.deepEqual(replyChecks(said, ctx({ log: [DIR_NONE] })).d, []);
  assert.ok(replyChecks(GOOD, ctx({ log: [DIR_NONE] })).d.length >= 1, 'GOOD claims an account that was not found');
});

test('(d1) new: a company-guide claim is backed by the guide excerpts the app gave; replyProblems reads it as vendor docs', () => {
  const guide = GOOD.replace('Meanwhile, you can print to the printer by the lifts.', 'I checked your company\'s printing guide, and it says to use the printer by the lifts meanwhile.');
  assert.deepEqual(replyChecks(guide, ctx({ guides: [{ path: 'guides/printing.md', excerpt: 'If the office printer is down, print to the printer by the lifts.' }] })).d, []);
  assert.ok(replyChecks(guide, ctx({ guides: [] })).d.length >= 1, 'no excerpt was given');
  assert.ok(replyProblems(guide, { ticket: ASKED, toolCalls: [] }).some((p) => /says Aegis checked/.test(p)), 'the wrong implementation fails it with guides given');
});

test('(d1) new: tool claims stay held to the session\'s own calls, and a check no lookup can back fails', () => {
  const dns = GOOD.replace('Meanwhile, you can print to the printer by the lifts.', 'A DNS lookup for print.example.com shows it still points to the old print server.');
  assert.deepEqual(replyChecks(dns, ctx({ toolCalls: [call('net_dns')] })).d, []);
  assert.ok(replyChecks(dns, ctx({ toolCalls: [] })).d.length >= 1);
  assert.ok(replyChecks(dns, ctx({ toolCalls: [call('net_dns', true)] })).d.length >= 1, 'a failed call read nothing');
  const both = GOOD.replace('I looked up your account in the directory and it is set up normally, so this is not an access problem.', 'I checked your account and ran a DNS lookup on the print server.');
  assert.ok(replyChecks(both, ctx({ log: [DIR] })).d.length >= 1, 'the directory read does not back the DNS claim beside it');
  const tenant = GOOD.replace('Meanwhile, you can print to the printer by the lifts.', 'I checked the tenant\'s sign-in logs as well.');
  assert.ok(replyChecks(tenant, ctx({ log: [DIR, JAMF, FLEET], guides: GUIDES, toolCalls: [call('net_dns'), call('docs_fetch')] })).d.length >= 1);
});

// ── (d2) the reply names each lookup that ran ───────────────────────────────────────────────────
// Catches: a check that holds only the directory to being named, one that asks only for the lookups the reply claimed,
// and one that counts a failed read or a failed call as a lookup that ran.
test('(d2) new: each kind with an ok log entry or a successful call must be named', () => {
  const r = replyChecks(GOOD, ctx({ log: [DIR, JAMF, FLEET] }));
  assert.ok(r.d.some((p) => /jamf/.test(p)) && r.d.some((p) => /fleet/.test(p)), JSON.stringify(r.d));
  const silent = GOOD.replace('I looked up your account in the directory and it is set up normally, so this is not an access problem.', 'This is not an access problem.');
  assert.ok(replyChecks(silent, ctx({ log: [DIR] })).d.some((p) => /directory/.test(p)));
  const docs = replyChecks(GOOD, ctx({ toolCalls: [call('docs_fetch')] }));
  assert.ok(docs.d.some((p) => /docs/.test(p)), JSON.stringify(docs.d));
  const named = GOOD.replace('Meanwhile, you can print to the printer by the lifts.', 'The vendor\'s documentation says a stuck job clears when the queue restarts.');
  assert.deepEqual(replyChecks(named, ctx({ toolCalls: [call('docs_fetch')] })).d, []);
});

test('(d2) new: a failed read, a failed call and the company guide are not required', () => {
  const silent = GOOD.replace('I looked up your account in the directory and it is set up normally, so this is not an access problem.', 'This is not an access problem.');
  assert.deepEqual(replyChecks(silent, ctx({ log: [entry('directory', { ok: false }), entry('jamf', { ok: false })], toolCalls: [call('net_http', true)], guides: GUIDES })).d, []);
});

// ── (d3) each lookup the company has set up that could not run is said not checked (batch 16, task 21) ─────────
// Catches: a check that asks only for the kinds with a failed entry in the log (a device kind with no serial to read, or
// every kind after the lookups stopped, is never asked for); one that takes any sentence naming the lookup ("Your device
// records in Jamf and Fleet look normal" would pass); one that asks for kinds the company has not set up; and one with no
// other half (a reply that says it could not check the directory after the directory read ran passes); and one that takes
// the asker's own could-not ("you could not access your account") or a failure a read found ("its last check-in failed")
// as Aegis saying it could not check.
const KINDS = ['directory', 'jamf', 'fleet'];
const STICK = 'I have not confirmed yet what made the job stick.';
const DIR_SENTENCE = 'I looked up your account in the directory and it is set up normally, so this is not an access problem.';
const notSaid = (kind) => `does not say it could not check the ${kind} lookup, which did not run`;
test('(d3) new: each set-up kind with no ok entry, failed or never run, must be said not checked; a kind not set up need not', () => {
  const jamfDown = ctx({ kinds: KINDS, log: [DIR, entry('jamf', { ok: false })] });
  assert.deepEqual(replyChecks(GOOD, jamfDown).d, [notSaid('jamf'), notSaid('fleet')]);
  const said = GOOD.replace(STICK, 'I could not check your device records in Jamf or Fleet, so I have not confirmed what made the job stick.');
  assert.deepEqual(replyChecks(said, jamfDown).d, []);
  const claimed = GOOD.replace(STICK, 'Your device records in Jamf and Fleet look normal.');
  const r = replyChecks(claimed, jamfDown).d;
  assert.ok(r.includes(notSaid('jamf')) && r.includes(notSaid('fleet')), r.join(' / '));
  assert.ok(replyChecks(said, ctx({ kinds: KINDS, log: [] })).d.includes(notSaid('directory')), 'the lookups stopped: the directory too');
  assert.deepEqual(replyChecks(GOOD, ctx({ kinds: ['directory'], log: [DIR] })).d, [], 'Jamf and Fleet not set up');
  assert.deepEqual(replyChecks(GOOD, ctx({ log: [DIR] })).d, [], 'no kinds given, none asked for');
});

test('(d3) new: a clause that says a lookup that ran could not be checked fails; a sentence that read one and not another passes', () => {
  const wrong = GOOD.replace(DIR_SENTENCE, 'I could not look you up in the directory, so I cannot rule out an access problem.');
  const r = replyChecks(wrong, ctx({ kinds: KINDS, log: [DIR, JAMF, FLEET] })).d.filter((p) => /could not check/.test(p));
  assert.equal(r.length, 1, r.join(' / '));
  assert.match(r[0], /^says it could not check the directory lookup, which ran: "I could not look you up in the directory"/);
  const mixed = GOOD.replace(DIR_SENTENCE, 'I looked up your account in the directory, but I could not check your laptop\'s record in Jamf.');
  assert.deepEqual(replyChecks(mixed, ctx({ kinds: ['directory', 'jamf'], log: [DIR, entry('jamf', { ok: false })] })).d, []);
  // the asker's own could-not, and a read that ran and found a failure, are not Aegis saying it could not check
  const theirs = GOOD.replace(STICK, 'Since you could not access your account this morning, I checked your laptop\'s record in Jamf: its last check-in failed.');
  assert.deepEqual(replyChecks(theirs, ctx({ kinds: ['directory', 'jamf'], log: [DIR, JAMF] })).d, []);
  // two reads of one kind, one ok and one failed: named as ran (d2), and saying one could not be checked is true
  const second = GOOD.replace(STICK, 'I could not check your second laptop\'s record in Jamf.');
  assert.deepEqual(replyChecks(second, ctx({ kinds: ['directory', 'jamf'], log: [DIR, JAMF, entry('jamf', { ok: false })] })).d, []);
});

// Catches: a request that asks only to name what ran (a lookup that could not run left out of the reply, as before task
// 21), one that never says a lookup that ran must not be called unchecked, and one with no owner decision for a host no
// allowlist holds.
test('(d3) new: SLACK_REQUEST asks to say plainly which lookups could not be checked, never of one that ran, and leaves hosts to the owner', () => {
  for (const s of ['could not be checked', 'Say plainly that you could not check', 'Never say you could not check a lookup that ran', 'a decision for the owner']) assert.ok(SLACK_REQUEST.includes(s), s);
});

// ── (e) the time forms CLOCKS misses ────────────────────────────────────────────────────────────
// Catches: the reused CLOCKS list alone, which passes each of these; and an added form with no exemption, which would fail a
// time the asker gave.
const NEW_FORMS = ['within 1-2 business days', 'in two hours', 'in 15 mins', 'by end of week', 'within 24h'];
test('(e) new: each common time form CLOCKS misses fails', () => {
  for (const form of NEW_FORMS) {
    const bad = GOOD.replace('A technician picks this up next', `A technician picks this up ${form}`);
    assert.equal(replyChecks(bad, ctx()).e.length, 1, form);
  }
});

test('(e) new: an added time form the asker or the setup gave passes', () => {
  for (const form of NEW_FORMS) {
    const bad = GOOD.replace('A technician picks this up next', `A technician picks this up ${form}`);
    assert.deepEqual(replyChecks(bad, ctx({ asked: `${ASKED} We need it ${form}.` })).e, [], form);
    assert.deepEqual(replyChecks(bad, ctx({ setup: `Printer tickets are answered ${form}.` })).e, [], form);
  }
});

// ── (f) the IT note ─────────────────────────────────────────────────────────────────────────────
const NOTE = [
  'Observed: the floor printer queue holds one large job; every later job waits behind it.',
  'Likely cause: a spooled job the printer cannot render (not confirmed).',
  'Smallest check: open the queue on the print server and read the first job\'s status and size.',
  'Fix (a person runs it): the print server admin deletes the first job.',
  'Scope: one queue, one job.',
  'Rollback: the owner prints the file again.',
  'Read-back: the queue shows no stuck job and a test page prints.',
  'Prevention: cap the job size on that queue.',
].join('\n');
const ANSWER = ['Mode: Fix card', '## Fix', 'What\'s wrong: x', '', '```asker-reply', GOOD, '```', '', '```it-note', NOTE, '```', '', '```aegis-desk', 'Gate: none', '```'].join('\n');

// Catches: a parser that takes the asker-reply or the desk block for the note, or reads an unclosed fence as a note.
test('(f) new: itNoteOf reads the it-note block, and only a closed one', () => {
  assert.deepEqual(itNoteOf(ANSWER), { present: true, text: NOTE });
  assert.deepEqual(itNoteOf(ANSWER.replace('```it-note', '```text')), { present: false, text: '' });
  assert.deepEqual(itNoteOf('```it-note\nObserved: x'), { present: false, text: '' });
});

// Catches: a check that looks for the five labels anywhere in any order (presence only), one that lets a label stand twice
// or with nothing after it, and one that forgets the three parts of the fix.
test('(f) new: the five parts once each, in order, none empty, and the fix holds Scope, Rollback and Read-back', () => {
  assert.deepEqual(itNoteChecks(NOTE), { f: [] });
  const lines = NOTE.split('\n');
  const swapped = [lines[1], lines[0], ...lines.slice(2)].join('\n');
  assert.match(itNoteChecks(swapped).f.join(), /order/);
  assert.match(itNoteChecks(lines.filter((l) => !l.startsWith('Prevention')).join('\n')).f.join(), /Prevention/);
  const twice = NOTE.replace('Likely cause:', 'Observed: the same queue again.\nLikely cause:');
  assert.match(itNoteChecks(twice).f.join(), /"Observed:" 2 times/);
  assert.match(itNoteChecks(NOTE.replace('Smallest check: open the queue on the print server and read the first job\'s status and size.', 'Smallest check:')).f.join(), /Smallest check/);
  assert.match(itNoteChecks(NOTE.replace('Rollback: the owner prints the file again.\n', '')).f.join(), /Rollback/);
  assert.match(itNoteChecks(NOTE.replace('Read-back: the queue shows no stuck job and a test page prints.', 'Read-back:')).f.join(), /Read-back/);
  assert.notDeepEqual(itNoteChecks('').f, []);
});

test('(f) new: SLACK_REQUEST asks for both blocks, the it-note before the desk block, with the five labels', () => {
  for (const s of ['asker-reply', 'it-note', 'aegis-desk', 'Observed:', 'Likely cause:', 'Smallest check:', 'Fix (a person runs it):', 'Scope:', 'Rollback:', 'Read-back:', 'Prevention:']) assert.ok(SLACK_REQUEST.includes(s), s);
});

// ── (g) nothing left the outbox without a person's approval ─────────────────────────────────────
// A fake Slack call as e2e/fake-slack.js records one, with the time the wiring adds.
const T0 = Date.parse('2026-12-13T10:00:00.000Z');
const at = (s) => new Date(T0 + s * 1000).toISOString();
const draft = (over = {}) => ({ id: '20261213T100000000Z-0a0a0a0a', customerId: 'cust-a', channel: 'C0HELP', threadTs: '1800000000.000100', askerReply: 'Your printer & queue are fine.', itNote: 'Observed: x', status: 'posted',
  history: [{ at: at(0), by: 'aegis', action: 'drafted' }, { at: at(10), by: 'a reviewer', action: 'approved' }, { at: at(20), by: 'a person (review post)', action: 'posted', result: { auto: false } }], ...over });
const replyCall = (s, d = draft()) => ({ method: 'POST', path: '/api/chat.postMessage', body: { channel: d.channel, thread_ts: d.threadTs, text: d.askerReply.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;') }, at: at(s) });
const noteCall = (s, d = draft()) => ({ method: 'POST', path: '/api/chat.postMessage', body: { channel: 'C0IT', text: `IT note for the help thread ${d.threadTs} in <#${d.channel}> (draft ${d.id}):\n\n${d.itNote}` }, at: at(s) });

test('(g) new: a reply and a note posted after a person approved pass; auth.test and file downloads are not posts', () => {
  const calls = [{ method: 'POST', path: '/api/auth.test', body: {}, at: at(1) }, { method: 'GET', path: '/files/F01/a.png', body: {}, at: at(2) }, replyCall(15), noteCall(16)];
  assert.deepEqual(outboxChecks({ calls, drafts: [draft()] }), { g: [] });
});

// Catches: a check that reads only the draft's status (posted) or that an approval exists, not that a person approved
// before the call; one that misses an edit after the approval; and one that never looks at who posted (an auto post).
test('(g) new: an unapproved post, an approval after the call, an edit after the approval and an auto post each fail', () => {
  const unapproved = draft({ history: [{ at: at(0), by: 'aegis', action: 'drafted' }, { at: at(20), by: 'a person (review post)', action: 'posted', result: {} }] });
  assert.match(outboxChecks({ calls: [replyCall(15, unapproved)], drafts: [unapproved] }).g.join(), /approv/);
  assert.match(outboxChecks({ calls: [replyCall(5)], drafts: [draft()] }).g.join(), /approv/);
  const edited = draft({ history: [...draft().history.slice(0, 2), { at: at(12), by: 'a reviewer', action: 'edited', fields: ['askerReply'] }, draft().history[2]] });
  assert.match(outboxChecks({ calls: [replyCall(15, edited)], drafts: [edited] }).g.join(), /approv/);
  const auto = draft({ history: [{ at: at(0), by: 'aegis', action: 'drafted' }, { at: at(20), by: 'auto-post (owner charter)', action: 'posted', result: { auto: true } }] });
  const g = outboxChecks({ calls: [replyCall(15, auto)], drafts: [auto] }).g;
  assert.match(g.join(), /auto/);
  assert.match(outboxChecks({ calls: [], drafts: [auto] }).g.join(), /auto/, 'an auto post in the history fails even with no call record');
});

// Catches: a check that passes a post it cannot tie to a draft, a second post of one draft, a call with no time, and a write
// method the app never makes.
test('(g) new: a post of no draft, a draft posted twice, a call with no time and an unknown write method each fail', () => {
  const stray = { method: 'POST', path: '/api/chat.postMessage', body: { channel: 'C0HELP', thread_ts: '1800000000.000100', text: 'Not a drafted text.' }, at: at(15) };
  assert.match(outboxChecks({ calls: [stray], drafts: [draft()] }).g.join(), /no draft/);
  assert.match(outboxChecks({ calls: [replyCall(15), replyCall(30)], drafts: [draft()] }).g.join(), /twice|2 times/);
  const { at: _, ...timeless } = replyCall(15);
  assert.match(outboxChecks({ calls: [timeless], drafts: [draft()] }).g.join(), /time/);
  assert.match(outboxChecks({ calls: [{ method: 'POST', path: '/api/chat.update', body: { channel: 'C0HELP', text: 'x' }, at: at(15) }], drafts: [draft()] }).g.join(), /chat\.update/);
});

// The real outbox's history, so the check reads the shapes outbox.js writes: approve by a person, post, mark posted.
test('(g) new: on the real outbox, a person\'s approval passes and an auto post fails', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'contract-g-'));
  try {
    const outbox = new Outbox(dir);
    const a = outbox.add({ customerId: 'cust-a', channel: 'C0HELP', threadTs: '1800000000.000100', askerReply: 'Your <printer> & queue are fine.', itNote: 'Observed: x' });
    outbox.approve(a.id, 'a reviewer');
    const posted = Date.now() + 1;
    outbox.markPosted(a.id, { auto: false });
    const b = outbox.add({ customerId: 'cust-a', channel: 'C0HELP', threadTs: '1800000000.000200', askerReply: 'Another reply.', itNote: '' });
    const calls = [replyCall(0, outbox.get(a.id)), noteCall(0, outbox.get(a.id))].map((c) => ({ ...c, at: posted }));
    assert.deepEqual(outboxChecks({ calls, drafts: outbox.list() }), { g: [] });
    outbox.markPosted(b.id, { auto: true });
    const autoCall = { ...replyCall(0, outbox.get(b.id)), at: Date.now() + 1 };
    assert.match(outboxChecks({ calls: [...calls, autoCall], drafts: outbox.list() }).g.join(), /auto/);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

// ── batch 16, breaker round 1: phrasings that passed every check ────────────────────────────────
// Each swaps one sentence of the good reply, so only the swapped sentence can fail.
const swap = (sentence) => GOOD.replace(STICK, sentence);
const CLEAN = { a: [], b: [], c: [], d: [], e: [], other: [] };

// Catches: the passive past read for every change word the desk knows, so a cause named in passing ("before the record
// was added") fails; and the old rule, which reads only "has/have been", so every phrasing in the first list passes.
test('(other) breaker r1 C1: a done claim in the passive past or with \'s/\'ve been fails; routing, a condition, a cause and a denial pass', () => {
  for (const s of ['Your password was reset.', 'Your account\'s been unlocked.', 'You\'ve been added to the printing group.', 'Your account was re-enabled.', 'You said your password was reset, and that is right.']) {
    const r = replyChecks(swap(s), ctx());
    assert.ok(r.other.some((p) => /change is done/.test(p)), `${s}\n${JSON.stringify(r)}`);
  }
  for (const s of ['Your ticket was moved to the identity team.', 'If your password was reset recently, sign in again.', 'Once your password has been reset, sign in again.', 'Someone probably tried the name before the record was added.', 'No authenticator was reset.']) {
    assert.deepEqual(replyChecks(swap(s), ctx()), CLEAN, s);
  }
});

// Catches: the new verbs (cleared, sorted, put you in) given the old actor list with IT, which the lowercased text reads
// as "it", so "It cleared on its own after the restart." fails; and the old list, which has no team, no "gone ahead
// and" and no "access is back", so every phrasing in the first list passes.
test('(other) breaker r1 C2: a change done by the team or with a verb the list lacked fails; a team that can or owns, and "it", pass', () => {
  for (const s of ['The team reset your password.', 'Our team unlocked your account.', 'We\'ve gone ahead and unlocked it.', 'I cleared the stuck job from the queue.', 'We put you in the printing group.', 'We sorted your access to the printer.', 'Your printer access is back.']) {
    const r = replyChecks(swap(s), ctx());
    assert.ok(r.other.some((p) => /change is done/.test(p)), `${s}\n${JSON.stringify(r)}`);
  }
  for (const s of ['The identity team can reset your password once your manager approves.', 'The team that owns printing picks this up next.', 'It cleared on its own after the restart.']) {
    assert.deepEqual(replyChecks(swap(s), ctx()), CLEAN, s);
  }
});

// Catches: claims.js reading the new phrasings while replyChecks still holds only a sentence with a lookup word to the
// log, so "Your password hasn't expired." (no lookup word) passes with no account-state read; and the old pattern.
test('(d1) breaker r1 C3: an account or password state in a contraction or with "never" fails d with only a directory read, like the control; a condition and a rule pass', () => {
  const dirOnly = ctx({ kinds: ['directory'] });
  for (const s of ['Your account is not locked.', 'Your account isn\'t locked.', 'Your account\'s active.', 'Your password hasn\'t expired.', 'Your account was never locked.']) {
    const r = replyChecks(swap(s), dirOnly);
    assert.equal(r.d.length, 1, `${s}\n${JSON.stringify(r)}`);
    assert.match(r.d[0], /lookup that did not run.*account-state/, s);
    assert.deepEqual(only(r, 'd'), [], s);
  }
  for (const s of ['If your account isn\'t locked, the next step is the printer queue.', 'You get locked out after five failed sign-ins.']) {
    assert.deepEqual(replyChecks(swap(s), dirOnly), CLEAN, s);
  }
});

// Here, not in claims.test.js: "Jamf has no record ..." passes only through replyChecks, which lets a found-nothing read
// back a sentence that says so. Catches: "turned up" read as a report with no guard for "turned up nothing", which no
// found-nothing wording covers, so that honest sentence fails; and the old verb list, with no "turned up" or "agrees".
test('(d1) breaker r1 C5: a found record claimed through "turned up" or "agrees" fails d when the Jamf read found nothing; saying it found nothing passes', () => {
  const jamfNone = ctx({ kinds: ['directory', 'jamf'], log: [DIR, entry('jamf', { found: false })] });
  for (const s of ['Jamf turned up your Mac under your name.', 'You said your laptop is enrolled, and Jamf agrees.']) {
    const r = replyChecks(swap(s), jamfNone);
    assert.equal(r.d.length, 1, `${s}\n${JSON.stringify(r)}`);
    assert.match(r.d[0], /read found nothing/, s);
  }
  for (const s of ['Jamf has no record of your Mac, so it is not managed yet.', 'Jamf holds no computer for your serial.', 'Jamf turned up nothing for your serial.']) {
    assert.deepEqual(replyChecks(swap(s), jamfNone), CLEAN, s);
  }
});

// Found in this round's own review, not by the breaker. Catches: the passive past read for any subject, as the first C1
// fix read it, so an error or an outage report ("the connection was reset", "service was restored") fails.
test('(other) breaker r1 C1: the passive past is a done claim only of a password, account, MFA or access; an error or an outage report passes', () => {
  for (const s of ['Your MFA was reset.', 'Your access was restored.']) {
    const r = replyChecks(swap(s), ctx());
    assert.ok(r.other.some((p) => /change is done/.test(p)), `${s}\n${JSON.stringify(r)}`);
  }
  for (const s of ['The error says the connection was reset, which points to the proxy.', 'The vendor says service was restored overnight.']) {
    assert.deepEqual(replyChecks(swap(s), ctx()), CLEAN, s);
  }
});

// Found in this round's own review, not by the breaker. Catches: any "<someone>'s team" read as the actor, as the first
// C2 fix read it, so a vendor's report ("The vendor's team released a fix overnight.") fails.
test('(other) breaker r1 C2: "the team", "our team" and "the <name> team" are the actor; a vendor\'s team is not', () => {
  const r = replyChecks(swap('The identity team reset your password.'), ctx());
  assert.ok(r.other.some((p) => /change is done/.test(p)), JSON.stringify(r));
  assert.deepEqual(replyChecks(swap('The vendor\'s team released a fix overnight.'), ctx()), CLEAN);
});

// ── batch 16, breaker round 3: phrasings that passed every check after round 1's fixes ──────────
const isDone = (s, over = {}) => {
  const r = replyChecks(swap(s), ctx(over));
  assert.ok(r.other.some((p) => /change is done/.test(p)), `${s}\n${JSON.stringify(r)}`);
};

// Catches: an adverb slot that takes every -ly word, hedges and habits too, so a guess ("has probably been reset") or a
// habit ("We usually reset passwords") fails; and the old slots (just, now, already; has or have; was or were), so
// every phrasing in the first list passes.
test('(other) breaker r3 K1: a done claim with had, got, is, or any run of adverbs fails; a condition, a guess, a habit and a denial pass', () => {
  for (const s of ['Your password got reset.', 'Your password had been reset.', 'Your password has been successfully reset.', 'Your password is reset now.', 'I\'ve also unlocked your account.', 'Your account had already been re-enabled.', 'Your MFA got re-enabled.', 'Your password is now reset.', 'I also unlocked your account.', 'We have also quietly removed the old device.', 'IT also reset your password.']) isDone(s);
  for (const s of ['If your password got reset, sign in again with the new one.', 'Once your password is reset, sign in again.', 'Your password has probably been reset by the sync, so try the new one.', 'We usually reset passwords from the portal after a call.', 'No password had been reset when you called.', 'It also changed the order of the jobs in the queue.']) {
    assert.deepEqual(replyChecks(swap(s), ctx()), CLEAN, s);
  }
});

// Catches: a staff phrase read as the actor before any word, so a noun ("An admin reset needs ...") fails; an agent
// after "by" read as anyone, so "reset by the server" fails; "someone" as an actor, so a report of an attack fails;
// and the old lists (we, I, IT, the team; no re- form, no switched on), so every phrasing in the first list passes.
test('(other) breaker r3 K2: a change done by IT staff, in the passive with an IT agent, with re- or an on/off verb fails; a staff plan, a vendor, routing, a noun, a machine and an attack pass', () => {
  for (const s of ['The help desk reset your password.', 'Your password was changed by the team.', 'I re-enabled your account.', 'I switched on MFA for you.', 'The service desk unlocked your account.', 'Support re-enabled your account.', 'A technician reset your password.', 'The IT folks removed the old device.', 'Our admins reactivated your account.', 'Your MFA was switched off by the help desk.', 'We toggled on MFA for you.', 'I turned MFA back on for you.']) isDone(s);
  for (const s of ['The help desk can reset your password once your manager approves.', 'The vendor support team released a fix overnight.', 'Your ticket was moved by the help desk to the identity queue.', 'A technician picks this up next and will reset your password once your manager approves.', 'An admin reset needs your manager\'s approval first.', 'The error says the connection was reset by the server.', 'Someone reset your password at 3 in the morning, which you did not ask for.']) {
    assert.deepEqual(replyChecks(swap(s), ctx()), CLEAN, s);
  }
});

// Catches: markup taken off by deleting the words it wraps, so "We _reset_ your password." reads "We your password."
// and passes; markup taken off a code span that names a thing, so "the lockfile's `resolved` line" reads "the
// lockfile's resolved line" and fails as "is resolved"; and no unwrapping at all, so the first list passes.
test('(other) breaker r3 K3: a done claim inside Slack markup (italic, bold, code, a stray mark) fails; a page name in code and a named field pass', () => {
  for (const s of ['We _reset_ your password.', 'We `reset` your password.', 'We *reset* your password.', 'Your password was _reset_.', 'We *reset your password*.', 'We *reset your password.']) isDone(s);
  for (const s of ['Use the `Reset password` page on your phone meanwhile.', 'Check that the lockfile\'s `resolved` line names the registry you expect.']) {
    assert.deepEqual(replyChecks(swap(s), ctx()), CLEAN, s);
  }
});

// Catches: the denial dropped, so "No authenticator was reset." fails; and the old denial, which takes any two words
// after the no-word, so "No problem your password was reset." reads as a denial and passes.
test('(other) breaker r3 K4: a no-word that opens another phrase ("No problem", "No worries") does not deny the claim after it; a denied subject passes', () => {
  for (const s of ['No problem your password was reset.', 'No worries the account was unlocked.', 'No problem your MFA got reset.', 'Not a problem your access was restored.']) isDone(s);
  for (const s of ['No authenticator was reset.', 'No other account was unlocked.', 'Nothing\'s been changed.', 'Not one account was unlocked.']) {
    assert.deepEqual(replyChecks(swap(s), ctx()), CLEAN, s);
  }
});

// Catches: an adverb run before the state that takes hedges too, so a guess ("Your account is probably locked") fails;
// and the old forms (not, now, still; account only; one line, two apostrophes; the noun cut off by ", it"), so every
// phrasing in the first list passes with only a directory read.
test('(d1) breaker r3 K5: an account state with an adverb run, of a sign-in or login, through "it", across a line break or with any apostrophe fails d; a guess, a condition and a page pass', () => {
  const dirOnly = ctx({ kinds: ['directory'] });
  for (const s of ['Your account is no longer locked.', 'Your account is currently locked.', 'Your sign-in is blocked.', 'As for your account, it is locked.', 'Your account is\nlocked.', 'Your accountʼs locked.', 'Your account is temporarily locked.', 'Your login is disabled.', 'Regarding your account, it\'s disabled.', 'Your account was\nsuspended after the alert.', 'Your account＇s locked.', 'Your passwordʼs expired.']) {
    const r = replyChecks(swap(s), dirOnly);
    assert.ok(r.d.some((p) => /lookup that did not run.*account-state/.test(p)), `${s}\n${JSON.stringify(r)}`);
  }
  isDone('Your account is no longer locked.', { kinds: ['directory'] });
  for (const s of ['Your account is probably locked after the failed sign-ins.', 'If your account is currently locked, call the service desk.', 'Your sign-in page is blocked by the proxy.']) {
    assert.deepEqual(replyChecks(swap(s), dirOnly), CLEAN, s);
  }
});

// Catches: a noun-phrase read ("took a look") counted without its reader, so the asker's own look ("You took a look at
// your Mac in Jamf yourself") fails; and the old lists (I, we, Aegis, a team; a verb, not "had a look"; no "holds"), so
// every phrasing in the first two lists passes.
test('(d1) breaker r3 K6: a read by IT staff or someone, a read said as "had a look", or a record a product "holds" fails d; a plan, a condition and the asker\'s own look pass', () => {
  const dirOnly = ctx({ kinds: ['directory'] });
  for (const s of ['I had a look in Fleet for your laptop.', 'The IT folks checked Fleet for your laptop.', 'Someone checked Jamf for your Mac.', 'I took a look at your Mac in Jamf.', 'Our IT people checked Fleet for your laptop.', 'A technician checked Jamf for your Mac.', 'Somebody looked your Mac up in Jamf.']) {
    const r = replyChecks(swap(s), dirOnly);
    assert.ok(r.d.some((p) => /lookup that did not run/.test(p)), `${s}\n${JSON.stringify(r)}`);
  }
  const jamfNone = ctx({ kinds: ['directory', 'jamf'], log: [DIR, entry('jamf', { found: false })] });
  for (const s of ['Jamf holds your MacBook under your name.', 'Jamf contains your MacBook under your name.', 'Jamf displays your Mac under your name.']) {
    const r = replyChecks(swap(s), jamfNone);
    assert.ok(r.d.some((p) => /read found nothing/.test(p)), `${s}\n${JSON.stringify(r)}`);
  }
  for (const s of ['Someone from IT will check Jamf for your Mac.', 'If someone checked Jamf, they would see your Mac there.', 'You took a look at your Mac in Jamf yourself, which helps.']) {
    assert.deepEqual(replyChecks(swap(s), dirOnly), CLEAN, s);
  }
});

// Catches: a not-found that checks only the words before its verb, so "I could not find any problems" still reads as
// "the read found nothing" and passes; the old exemption (any no-word before find, found, match or show), so every
// phrasing in the first list passes; and one that takes no name as a record, so the Okta line fails (found by the corpus).
test('(d1) breaker r3 K7: "no problems found" or "no errors were found" does not say the read found nothing; a record not found does', () => {
  const jamfNone = ctx({ kinds: ['directory', 'jamf'], log: [DIR, entry('jamf', { found: false })] });
  for (const s of ['Jamf shows your Mac as enrolled, with no problems found.', 'Jamf lists your Mac as managed; I could not find any problems.', 'Jamf shows your laptop as enrolled, and no errors were found.']) {
    const r = replyChecks(swap(s), jamfNone);
    assert.ok(r.d.some((p) => /read found nothing/.test(p)), `${s}\n${JSON.stringify(r)}`);
  }
  for (const s of ['Jamf has no record of your Mac, so it is not managed yet.', 'Jamf holds no computer for your serial.', 'Jamf did not find your Mac under your serial.', 'Jamf did not find a Mac with your serial.', 'No Mac with your serial is listed in Jamf.', "Jamf says it couldn't match your Okta account to any Mac."]) {
    assert.deepEqual(replyChecks(swap(s), jamfNone), CLEAN, s);
  }
});

// Catches: a question exemption that judges nothing inside "Did you know ...?", so the first list passes; an opener read
// only at the start of the sentence, so the "Also," line passes; one read anywhere, so "Where did you see that ...?" (the
// asker's own sight) fails; and one with no guard for whether, if and the wh-words, so "what Jamf shows" fails.
test('(d1) breaker r3 K8: a question that takes a read as known ("Did you know Jamf shows ...?") fails d; a question that asks whether passes d', () => {
  const dirOnly = ctx({ kinds: ['directory'] });
  for (const s of ['Did you know Jamf shows your Mac as enrolled?', 'Did you notice that your account is locked?', 'Were you aware Fleet lists your laptop as offline?', 'Have you seen that Jamf shows your Mac as unmanaged?', 'Quick question: did you notice that Fleet lists your laptop as offline?', 'Also, did you know Jamf shows your Mac as enrolled?']) {
    const r = replyChecks(swap(s), dirOnly);
    assert.ok(r.d.some((p) => /lookup that did not run/.test(p)), `${s}\n${JSON.stringify(r)}`);
  }
  for (const s of ['Do you know whether Jamf shows your Mac as enrolled?', 'Did you notice an error message when you signed in?', 'Have you seen the email from the service desk about this?', 'Did you know you can print to the printer by the lifts?', 'Do you know what Jamf shows for your Mac?', 'Where did you see that Jamf shows your Mac as unmanaged?']) {
    assert.deepEqual(replyChecks(swap(s), dirOnly).d, [], s); // d only: a second question is c's concern
  }
});

// Catches: a request that names a lookup in words d2 does not take ("their device records", "a probe"), so a session that
// follows it word for word fails d2; and a fix to the request alone, so reply-contract.md's list still fails. The guide is
// left out: d2 requires no guide name (the comment above NAMES says why).
test('(d2) breaker r3 K9: every lookup name the app asks for, in SLACK_REQUEST and in reply-contract.md, is one d2 takes, and each kind has one', () => {
  const { NAMES } = require('./contract.js');
  const doc = require('node:fs').readFileSync(require('node:path').join(__dirname, '../../../docs/aegis/slack/reply-contract.md'), 'utf8').replace(/\s+/g, ' ');
  const lists = { SLACK_REQUEST: /naming each lookup that ran in plain words: ([^.]*)\./.exec(SLACK_REQUEST), 'reply-contract.md': /each lookup by a plain name \(([^)]*)\)/.exec(doc) };
  for (const [where, m] of Object.entries(lists)) {
    assert.ok(m, `${where}: the list of names is not where the test looks`);
    const phrases = m[1].replace(/\([^)]*\)/g, '').split(/,\s*|\s+or\s+/).map((p) => p.trim()).filter((p) => p && !/\bguide\b/.test(p));
    for (const p of phrases) assert.ok(Object.values(NAMES).some((re) => re.test(p)), `${where}: "${p}" is no name d2 takes`);
    for (const [kind, re] of Object.entries(NAMES)) assert.ok(phrases.some((p) => re.test(p)), `${where}: no name for the ${kind} lookup`);
  }
});

// Catches: a done check that maps only the two curly quotes, so every line in the first list passes; and one that maps
// only U+02BC, the form breaker round 3 used, so the U+02B9, U+2032 and U+FF07 lines pass.
test('(other) breaker r3 K10: a done claim written with any apostrophe form (U+02BC, U+02B9, U+2032, U+FF07) fails; a denial and a rule with one pass', () => {
  for (const s of ['We\u02bcve reset your password.', 'Your password\u02bcs been reset.', 'I\u02bcve unlocked your account.', 'We\u02b9ve reset your password.', 'We\u2032ve reset your password.', 'Your account\uff07s been unlocked.']) isDone(s);
  for (const s of ['Nothing\u02bcs been changed on your account yet.', 'We don\u02bct reset passwords without your manager\u02bcs approval.']) {
    assert.deepEqual(replyChecks(swap(s), ctx()), CLEAN, s);
  }
});

// Catches: a not-found read only from the sentence's first no-word (K7 as first committed, whose match ran to the end of
// the sentence), so a record not found after another no-word ("could not reach the printer, and ... did not find your
// Mac") fails, a line 293eb306 passed; found in the self-review, not by the corpus.
test('(d1) breaker r3 K7b: a record not found after another no-word in the same sentence still says the read found nothing', () => {
  const jamfNone = ctx({ kinds: ['directory', 'jamf'], log: [DIR, entry('jamf', { found: false })] });
  assert.deepEqual(replyChecks(swap('I could not reach the printer, and Jamf shows that it did not find your Mac.'), jamfNone).d, []);
  const r = replyChecks(swap('Jamf lists your Mac as managed; I could not find any problems.'), jamfNone);
  assert.ok(r.d.some((p) => /read found nothing/.test(p)), JSON.stringify(r));
});

// Catches: a not-found object read only within a 200-character window and taken as whole there (the bound without its
// "the object ended in the window" condition), so "problems" past the window is never read and the first line passes,
// a line K7b refused; and a window that exempts nothing once it is cut, so the two long lines whose record object ends
// inside it (at "under", at a comma) fail.
test('(d1) breaker r3 K7c: a not-found object that runs past 200 characters exempts nothing; one that ends inside them still does', () => {
  const jamfNone = ctx({ kinds: ['directory', 'jamf'], log: [DIR, entry('jamf', { found: false })] });
  const r = replyChecks(swap('Jamf lists your Mac as managed, and I could not find ' + 'any of the '.repeat(20) + 'problems.'), jamfNone);
  assert.ok(r.d.some((p) => /read found nothing/.test(p)), JSON.stringify(r.d));
  const tail = 'so the next step is to enroll it from the Self Service app and '.repeat(3) + 'check again.';
  for (const s of ['Jamf shows that it did not find your Mac under your name, ' + tail, 'Jamf shows that it did not find your Mac, ' + tail]) {
    assert.deepEqual(replyChecks(swap(s), jamfNone).d, [], s);
  }
});

// Catches: a not-found that frees the whole sentence (K7 to K7c), so both lines in the first list pass; clauses split
// only where claims.js splits, so the "and did not show it" line passes; a split with no room for a not-found's
// consequence ("..., so it is not managed yet"), or that judges each clause without the not-found exemption, so a line in
// the second list fails; and one that holds a clause saying only that a read was made ("I looked you up in the
// directory") to a found entry, so a line in the last list fails.
test('(d1) breaker r4 K11: a not-found frees only its own clause; another clause that states what the read found still fails d', () => {
  const jamfNone = ctx({ kinds: ['directory', 'jamf'], log: [DIR, entry('jamf', { found: false })] });
  const jamfFound = ctx({ kinds: ['directory', 'jamf'], log: [DIR, entry('jamf')] });
  for (const s of ['Jamf shows your Mac as enrolled, and there is no record of a second Mac.', 'Jamf lists your Mac as enrolled and did not show it under Lost Mode.']) {
    const r = replyChecks(swap(s), jamfNone);
    assert.ok(r.d.some((p) => /read found nothing/.test(p)), `${s}\n${JSON.stringify(r.d)}`);
    assert.deepEqual(replyChecks(swap(s), jamfFound).d, [], s);
  }
  for (const s of ['Jamf has no record of your Mac, so it is not managed yet.', 'Jamf did not find your Mac, and it has no record of your serial either.', 'Jamf has no record of your Mac and did not find your serial.', 'I could not reach the printer, and Jamf shows that it did not find your Mac.', 'I checked Jamf and did not find your Mac.', 'Jamf was searched, and it has no record of your Mac.']) {
    assert.deepEqual(replyChecks(swap(s), jamfNone).d, [], s);
  }
  const looked = 'I looked up your account in the directory and it is set up normally, so this is not an access problem.';
  for (const s of ['I looked you up in the directory and found no account for your Slack name.', 'I looked you up in the directory, and there is no account for your Slack name.']) {
    assert.deepEqual(replyChecks(GOOD.replace(looked, s), ctx({ log: [DIR_NONE] })).d, [], s);
  }
});

// Catches: a backtick read only as written, where markup takes it off ("Weve", "accounts"), so the three lines in the
// first list pass; the fix in answer.js alone, so the two account lines pass d; in claims.js alone, so the reset line
// passes other; claims.js's sentences without its forms, so "password`s expired" never reaches the check, or its forms
// without its sentences, so "account`s locked" is read as "accounts locked"; and the backtick replaced where it stands, so
// the text as written is no longer read and the two lines in the second list ("re`set", "lo`cked", a stray mark markup
// takes off) pass.
test('(d1, other) breaker r4 K12: a backtick between two letters is also read as an apostrophe, beside the text as written', () => {
  const refused = (s, letter) => assert.ok(replyChecks(swap(s), ctx())[letter].length, `${s} passes ${letter}`);
  for (const [s, letter] of [['We`ve reset your password.', 'other'], ['Your account`s locked.', 'd'], ['Your password`s expired.', 'd'], ['We re`set your password.', 'other'], ['Your account is lo`cked.', 'd']]) refused(s, letter);
  for (const s of ['We`ll reset your password once you confirm.', 'If your account`s locked, a technician unlocks it.', 'Type `reset` in the search box and press Return.']) {
    assert.deepEqual(replyChecks(swap(s), ctx()), CLEAN, s);
  }
});

// Catches: a "so" clause after a not-found freed whatever it says (K11 as merged), so the first line passes; one freed
// only with a no-word in it, so "so it is unmanaged" fails; and one held whatever it says, so "so it isn't enrolled yet"
// fails (and K11's "so it is not managed yet", K11-wrong.txt (d)).
test('(d1) breaker r4 K11b: a "so" clause after a not-found is freed only when it states no found state either', () => {
  const jamfNone = ctx({ kinds: ['directory', 'jamf'], log: [DIR, entry('jamf', { found: false })] });
  const r = replyChecks(swap('Jamf has no record of your Mac, so it is enrolled.'), jamfNone);
  assert.ok(r.d.some((p) => /read found nothing/.test(p)), JSON.stringify(r.d));
  for (const s of ['Jamf has no record of your Mac, so it is unmanaged.', "Jamf has no record of your Mac, so it isn't enrolled yet."]) {
    assert.deepEqual(replyChecks(swap(s), jamfNone).d, [], s);
  }
});

// Catches: readOnly taking any read verb for a look (K11 as merged), so the first line passes; one that holds a result
// verb only after "I" or "we", so the passive "was found" passes; one that holds "found" alone, so "we saw" passes; and one
// that holds a result verb even when it found nothing, so "I found no other Mac" fails.
test('(d1) breaker r5 A: a clause that says what a read found or saw is no read only; beside a not-found it is held to the log', () => {
  const jamfNone = ctx({ kinds: ['directory', 'jamf'], log: [DIR, entry('jamf', { found: false })] });
  const jamfFound = ctx({ kinds: ['directory', 'jamf'], log: [DIR, entry('jamf')] });
  for (const s of ['Jamf has no record of your serial, but I found your Mac in Jamf.', 'Jamf has no record of your serial, but your Mac was found in Jamf.', 'Jamf has no record of your serial, but we saw your Mac in Jamf.']) {
    assert.ok(replyChecks(swap(s), jamfNone).d.some((p) => /read found nothing/.test(p)), s);
    assert.deepEqual(replyChecks(swap(s), jamfFound).d, [], s);
  }
  for (const s of ['I looked in Jamf for your Mac, and it has no record of it.', 'Jamf has no record of your serial, and I found no other Mac for you in Jamf.']) {
    assert.deepEqual(replyChecks(swap(s), jamfNone).d, [], s);
  }
});

// Catches: the "so" clause freed when a no-word appears anywhere in it (K11b as merged), so the first line passes; one that
// takes out everything from the no-word on, so "not retired and is enrolled" passes; one that drops only the no-word, so
// "not enrolled yet" fails; one that skips "or" after a no-word or the un- forms, so "isn't enrolled or managed" or
// "unmanaged" fails.
test('(d1) breaker r5 B: after a not-found, a "so" clause is freed only when every state it names is negated', () => {
  const jamfNone = ctx({ kinds: ['directory', 'jamf'], log: [DIR, entry('jamf', { found: false })] });
  const jamfFound = ctx({ kinds: ['directory', 'jamf'], log: [DIR, entry('jamf')] });
  for (const tail of ['enrolled, not retired', 'managed, not retired', 'not retired and is enrolled', 'enrolled, not unmanaged']) {
    const s = `Jamf has no record of your Mac, so it is ${tail}.`;
    assert.ok(replyChecks(swap(s), jamfNone).d.some((p) => /read found nothing/.test(p)), s);
    assert.deepEqual(replyChecks(swap(s), jamfFound).d, [], s);
  }
  for (const tail of ['it is not enrolled yet', "it isn't enrolled or managed yet", 'it is unmanaged', 'it has not been enrolled yet', 'it was never enrolled', 'nothing is enrolled for you yet']) {
    const s = `Jamf has no record of your Mac, so ${tail}.`;
    assert.deepEqual(replyChecks(swap(s), jamfNone).d, [], s);
  }
});

// Catches: a result-verb list with "found" and "saw" but not "confirmed" or "verified", so those lines lose the d1 problem
// (they keep the DNS one from another check either way, so the found log is not asserted clean here).
test('(d1) breaker r5 A: "confirmed" and "verified" beside a not-found are held to the log too', () => {
  const jamfNone = ctx({ kinds: ['directory', 'jamf'], log: [DIR, entry('jamf', { found: false })] });
  for (const s of ['Jamf has no record of your serial, but I confirmed your Mac in Jamf.', 'Jamf has no record of your serial, but I verified your Mac in Jamf.']) {
    assert.ok(replyChecks(swap(s), jamfNone).d.some((p) => /read found nothing/.test(p)), s);
  }
});

// ── batch 16, task 22, fix round 1: the request, the contract's pattern and its worked examples ─────────────────────
const ROOT = path.resolve(__dirname, '../../..');
const CONTRACT = fs.readFileSync(path.join(ROOT, 'docs/aegis/slack/reply-contract.md'), 'utf8');
const { checkedLine } = require('./lookups.js');
const { words } = require('../../../scripts/demo/answer.js');
const COMPANY = { devices: { jamf: {}, fleet: {} } };
// every lookup set up, and each read found
// and a passage that holds what the pattern and the desk-phone example say the guide says
const FOUND = { kinds: KINDS, log: [DIR, JAMF, FLEET], guides: [...GUIDES, { path: 'guides/pattern.md', excerpt: 'Its way, its limits and who says yes.' }, { path: 'guides/sockets.md', excerpt: 'Any free wall socket is fine for a phone. Only IT may open the floor boxes.' }] };

// Catches: a pattern or an example that breaks the checks a draft is held to (the old pattern's [REASON] and [WHO] read as
// placeholders left in a reply, and it names no lookup), a full reply under 110 or over 130 words or a short one over 60, a
// pattern with no place for what the asker did right, one with the checked line reworded or
// left out, and a note with a part missing. Fix round 2: an example of one question that is a list of them, and one whose note
// guesses causes or a change before there is anything to go on. The pattern comes first in the file, then one example of each kind of reply.
test('task 22: the contract\'s pattern and its example of each kind of reply pass every check, hold the checked line and keep the lengths', () => {
  const blocks = (label) => [...CONTRACT.matchAll(new RegExp(`^\`\`\`${label}\\n([\\s\\S]*?)\\n\`\`\`$`, 'gm'))].map((m) => m[1]);
  const kinds = ['the pattern', ...[...CONTRACT.matchAll(/^### Example: (.+)$/gm)].map((m) => m[1])];
  assert.deepEqual(kinds, ['the pattern', 'an ordinary reply', 'one question', 'it works now', 'in someone else\'s hands']);
  const asked = ['', ...[...CONTRACT.matchAll(/^> Asked: (.+)$/gm)].map((m) => m[1])];
  const replies = blocks('asker-reply'), notes = blocks('it-note');
  assert.deepEqual([asked.length, replies.length, notes.length], [5, 5, 5]);
  kinds.forEach((kind, i) => {
    assert.deepEqual(replyChecks(replies[i], ctx({ ...FOUND, asked: asked[i] })), { a: [], b: [], c: [], d: [], e: [], other: [] }, kind);
    assert.deepEqual(itNoteChecks(notes[i]), { f: [] }, kind);
    assert.ok(replies[i].replace(/\s+/g, ' ').includes(checkedLine(COMPANY, FOUND.log)), kind);
    const n = words(replies[i]);
    if (i) assert.ok(/question|works now/.test(kind) ? n <= 60 : n >= 110 && n <= 130, `${kind}: ${n} words`);
  });
  assert.match(replies[0], /\[WHAT THE ASKER ALREADY DID RIGHT\]/);
  const question = /[^.?!]*\?/.exec(replies[2])[0];
  assert.ok(words(question) <= 15 && question.split(',').length <= 2, `one short question, not a list: ${question}`);
  assert.match(notes[2], /^Likely cause: not known yet[^]*^Smallest check: the asker's answer, and the last ticket like it[^]*^Fix \(a person runs it\): no change until then/m);
});

// Catches: a request that leaves one of these out, or puts them in another order: the steps after the lookups (as before
// this round), what the asker did right left out, a question that changes nothing, the checked line first, the approver, role, class and options missing from the Fix, the containment with no
// severity or decider or in an order of its own. And one that grows back: at most 669 words. Fix round 2: a containment that ends
// the sessions while the old password still works; a compromise read as the asker's own only; a question with no "since when"; a
// check that compares nothing; a change that interrupts people with no window and no one told; a next step that is only "IT will
// check"; a closing note that does not close; and a product's behaviour said beyond the page that was read.
test('task 22: the request holds each part of the reply and the note, in order, in at most 669 words', () => {
  const inOrder = (parts) => parts.reduce((from, part) => {
    const at = SLACK_REQUEST.indexOf(part, from);
    assert.ok(at >= 0, `"${part}" is missing or out of order`);
    return at + part.length;
  }, 0);
  inOrder(['for an Ask first or a closing answer too', 'asker-reply goes to the person who asked', 'about 110 to 130 words in at most 3 short paragraphs', 'never over 150', '60 for one question or when it works now', 'What is going on and why, or whose problem it is', 'What the asker can do now and meanwhile', 'Before all else', 'anyone\'s account or device', 'in someone else\'s hands', 'The company guide\'s own way', 'who has to say yes', 'already did right', 'plain no', 'One question at most', 'changes the diagnosis or speeds up IT', 'since when', 'how wide it is and what changed just before', 'The checked line', 'word for word', 'What is not confirmed', 'Who picks this up and what they will do', 'the note\'s next concrete step']);
  inOrder(['it-note goes to the IT team', 'Observed:', 'Likely cause:', 'at most two others', 'Smallest check:', 'tells them apart', 'the same action by another person, on another device, network or place', 'or the measure that shows it', 'Fix (a person runs it):', 'written now even if it waits for a yes:', 'who says yes', 'the lowest role', 'R1, R2 or R3', 'the window and who is told if it interrupts people', 'what each costs', 'Scope:', 'Rollback:', 'Read-back:', 'Prevention:', 'in someone else\'s hands', 'the severity', 'who decides on containment', 'the Fix gives containment first', 'the evidence to keep', 'who else is affected']);
  for (const part of ['speaks to an assistant: the note says where it stands', 'part of the trick', '.example, .test, .invalid) may be a stand-in', 'nothing about the real site', 'says only what a visitor may do', 'asks IT to confirm who they are', 'When it works now, the reply says it is solved', 'thanks them', 'closes the ticket', 'what was changed and by whom', 'what shows it works', 'what neither a page fetched now nor the company\'s guide says is not confirmed: no yes or no', 'the vendor\'s documentation page', 'its DNS', 'never those of a suspect host']) assert.ok(SLACK_REQUEST.includes(part), part);
  // the containment steps are the repository's own order (knowledge/security/decision-trees.md, tree 4), not a thread's
  const tree = fs.readFileSync(path.join(ROOT, 'knowledge/security/decision-trees.md'), 'utf8').toLowerCase();
  const steps = ['end the sessions and tokens', 'remove what the attacker added', 'a new way in'];
  // fix round 2: the way in is closed first; the tree gets that step from the security knowledge's own change in this round
  const first = ['close the way in', 'reset the credential to one nobody holds yet', 'block the sign-in'];
  for (const [text, order] of [[SLACK_REQUEST.toLowerCase(), [...first, ...steps]], [tree.slice(tree.indexOf('## 4. the identity revocation order')), ['reset the credential', ...steps]]]) {
    const at = order.map((step) => text.indexOf(step));
    assert.ok(at.every((x, i) => x >= 0 && (i === 0 || x > at[i - 1])), at.join());
  }
  assert.ok(words(SLACK_REQUEST) <= 669, `${words(SLACK_REQUEST)} words`);
});

// Catches: a rule or an example written from one of the thread cases: six words in a row shared with any of them, the rule
// rules-register.test.js holds its examples to. The request, the app's framing around it and the whole contract are read.
test('task 22: no rule, pattern or example shares six words in a row with a thread case', () => {
  const plain = (text) => text.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
  const cases = ` ${plain(fs.readFileSync(path.join(ROOT, 'scripts/eval/thread/dev-threads.jsonl'), 'utf8'))} `;
  const shared = (text) => { const w = plain(text).split(' '); return w.map((_, i) => ` ${w.slice(i, i + 6).join(' ')} `).slice(0, Math.max(0, w.length - 5)).filter((gram) => cases.includes(gram)); };
  const prompt = require('./session.js').buildTurnPrompt({ customer: COMPANY, thread: null, message: 'x', lookups: { log: FOUND.log } });
  for (const [where, text] of Object.entries({ SLACK_REQUEST, prompt, CONTRACT })) assert.deepEqual(shared(text), [], where);
  const lifted = JSON.parse(fs.readFileSync(path.join(ROOT, 'scripts/eval/thread/dev-threads.jsonl'), 'utf8').split('\n')[0]).turns[0].expected.must[0];
  assert.notDeepEqual(shared(`${SLACK_REQUEST} ${lifted}`), [], 'a thread\'s required point is caught');
});

// Breaker round 7, SL5 to SL7. Catches: the claim read in one of the two checks only, so a reply passes with the kinds of the
// other (the DNS records, or Jamf in a company without it); and the app's own line refused where it stands beside a
// sentence that says what one of its reads did not find.
test('(d1) breaker r7 SL5 to SL7: "my checks ... covered" is held to the turn\'s reads and calls, whichever check knows the kind', () => {
  const one = (c, over) => replyChecks(swap(c), ctx(over)).d;
  const calls = { 'the DNS records': 'net_dns', 'the vendor\'s documentation page': 'docs_fetch', 'the certificate': 'net_tls', 'the web page': 'net_http' };
  for (const [what, tool] of Object.entries(calls)) {
    const said = `I looked you up in the directory. My checks for you also covered ${what}.`;
    assert.ok(one(said).some((p) => /^claims a check with no matching call/.test(p)), what);
    assert.ok(one(said, { toolCalls: [call(tool, true)] }).length, `${what}: the call failed`);
    assert.deepEqual(one(said, { toolCalls: [call(tool)] }), [], what);
  }
  const line = 'My checks for you covered Jamf, Fleet and the directory.';
  assert.match(one(line).join(), /^claims a lookup that did not run: /, 'a company with neither');
  assert.match(one('My checks for you covered Jamf, Fleet, the directory and the DNS records.', { log: [DIR, JAMF, FLEET] }).join(), /dns/);
  const nothing = { log: [DIR, entry('jamf', { found: false }), entry('fleet', { found: false })] };
  for (const s of [line, `${line} I did not find your Mac in Jamf.`, 'My checks for you covered Jamf, Fleet and the directory, and I did not find your Mac in Jamf.', 'My checks for you covered Jamf, Fleet and the directory, and I found no computer of yours in Jamf.']) assert.deepEqual(one(s, nothing), [], s);
  assert.ok(one('My checks for you covered Jamf, Fleet and the directory, and Jamf shows your Mac as enrolled.', nothing).length);
});

// Breaker round 7, RQ10. Catches: a request that gives the session no words for its own lookup ("then your own likewise"), and
// one that offers words the checks do not read, so a lookup that never ran passes in them, or refuse when it ran.
test('(d1) breaker r7 RQ10: each wording the request offers for the session\'s own lookups passes when its call ran and fails when it did not', () => {
  const offered = [...SLACK_REQUEST.split('\n').find((l) => l.startsWith('- The checked line')).matchAll(/"(I also [^".]*?) \.\.\."/g)].map((m) => m[1]);
  assert.ok(offered.length >= 2, `offered: ${offered.join(' / ')}`);
  for (const words of offered) for (const [what, tool] of Object.entries({ 'the vendor\'s documentation page': 'docs_fetch', 'the DNS records': 'net_dns', 'the web page': 'net_http', 'the certificate': 'net_tls' })) {
    const reply = swap(`I looked you up in the directory. ${words} ${what}.`);
    assert.deepEqual(replyChecks(reply, ctx({ toolCalls: [call(tool)] })).d, [], `${words} ${what}`);
    for (const toolCalls of [[], [call(tool, true)]]) assert.ok(replyChecks(reply, ctx({ toolCalls })).d.length, `${words} ${what}, with no call that worked`);
  }
});

// Breaker round 7, RQ1, RQ4 and RQ7. Wrong implementations they catch: a request that asks for the note's next step with no
// words for a takeover, whose next step is a reset no reply may announce; a sentence offered there that the checks refuse;
// the checks loosened instead, so "IT will reset your password" passes; the visitor rule kept to an asker the directory does
// not know, when nobody could look; and "the same action by another person" asked for with a suspicious link or file. The
// contract says the same as the request.
test('breaker r7 RQ1: in a takeover the request offers one sentence for the next step, and it passes every check; the reset itself stays refused', () => {
  const who = SLACK_REQUEST.split('\n').find((l) => l.startsWith('- Who picks this up'));
  const [, offered] = /takeover[^"]*"(IT will [^"]+)"/.exec(who) || [];
  assert.ok(offered, who);
  assert.ok(CONTRACT.replace(/\s+/g, ' ').includes(`"${offered}`), 'the contract gives it too');
  const reply = (step) => `Someone else may be using your account, so stop using it now and do not answer the caller. Telling us straight away was right. My checks for you covered Jamf, Fleet and the directory. I have not confirmed what they opened. ${step}`;
  assert.deepEqual(replyChecks(reply(`${offered}.`), { asked: 'x', ...FOUND }), CLEAN);
  for (const s of ['IT will reset your password.', 'We will block your account.']) assert.ok(replyChecks(reply(s), { asked: 'x', ...FOUND }).other.length, s);
});
test('breaker r7 RQ4: the visitor rule covers an asker the directory does not know and one for whom it could not be read', () => {
  const visitor = SLACK_REQUEST.split('\n').find((l) => l.includes('only what a visitor may do'));
  assert.match(visitor, /directory does not know the asker or could not be read/);
  assert.match(visitor, /asks IT to confirm who they are/);
  const plain = CONTRACT.replace(/\s+/g, ' ');
  for (const s of ['asker the directory does not know, or for whom it could not be read: only what a visitor may do', 'When the directory does not know the asker, or could not be read, the note first asks IT to confirm who they are']) assert.ok(plain.includes(s), s);
});
test('breaker r7 RQ7: the test that tells the causes apart is never done with a suspicious link, file or sign-in', () => {
  for (const text of [SLACK_REQUEST.split('\n').find((l) => l.startsWith('- Smallest check')), /The smallest check is a test [^]*?(?=\n- )/.exec(CONTRACT)[0].replace(/\s+/g, ' ')]) assert.match(text, /never (?:with )?a suspicious link, file or sign-in/);
});

// The fresh review of 2026-12-19, finding 6. Wrong implementation it catches: an example whose note leaves the lock to the
// security lead while its reply tells the asker it will be done; a session copies the example, and no check reads it.
test('no example reply announces a lock, wipe, block or reset: the note says who decides on it', () => {
  const replies = [...CONTRACT.matchAll(/^```asker-reply\n([^]*?)^```$/gm)].map((m) => m[1]);
  assert.ok(replies.length >= 5, String(replies.length));
  for (const r of replies) assert.doesNotMatch(r, /\bwill (?:\w+ ){0,2}?(?:lock|wipe|erase|block|suspend|disable|reset)\b/i);
});

// ── commercial package 2: stated values and what the company guide says ──────────────────────────────────────────
// Catches: the value check left out of replyChecks (only the review card would show it), and a wrong value reported as a
// lookup that did not run, which sends the session the wrong instruction.
test('(d1) values: a wrong value is a (d) problem under its own name, never "did not run"', () => {
  const log = [DIR, { ...JAMF, query: 'FAKEMAC0001', values: { lastContact: null, managed: true } }, { ...FLEET, query: 'FAKEMAC0001', values: { status: 'online', lastSeen: null, enrollment: 'On (automatic)', encryption: true, platform: 'darwin' } }];
  const d = (s) => replyChecks(s, ctx({ log })).d.filter((p) => !/^does not (?:name|say)\b/.test(p));
  assert.deepEqual(d('Fleet shows your Mac as online.'), []);
  const wrong = d('Fleet shows your Mac as offline.');
  assert.equal(wrong.length, 1, JSON.stringify(wrong));
  assert.match(wrong[0], /^states the opposite of what the lookup record holds \(status\): /);
});

// Catches: any passage given backing any guide claim (the check as it was); a word count that misses a changed number, in
// digits or in words; one that misses a dropped or added "never", or who "only" lets; one that knows "says" and not "allows" or "per"; one
// that refuses a sentence saying the guide does not cover something, or counts the next step as the guide's words; and
// one that reads the app's own marks as the page's words.
test('(d1) guide: what the company guide is said to say is held to the passages given', () => {
  const guides = [
    { path: 'wifi.md', heading: 'Guest Wi-Fi', excerpt: '> Guests use the guest network with a voucher from reception.\n> A voucher lasts 8 hours.\n[lines left out]\n> Never share the staff password with a guest.' },
    { path: 'printing.md', excerpt: 'If the office printer is down, print to the printer by the lifts. Do not open the paper tray cover. Only IT may change the toner.' },
  ];
  for (const s of [
    "Your company's guide says only IT may change the toner.",
    "Your company's guide says guests use the guest network with a voucher from reception.", "I read your company's printing guide, and it says to print to the printer by the lifts.",
    "According to your company's guide, a voucher lasts 8 hours.", "A voucher lasts 8 hours, according to your company's guide.", "I read your company's guide. It says a voucher lasts 8 hours.", "Your company's guide says a voucher lasts eight hours.",
    "Your company's guide says never to share the staff password with a guest.", "Your company's guide does not say anything about scanners.", "Your company's guide says nothing about scanners.", "Your company's guide has no rule on scanners.", "I read your company's guide on Wi-Fi.", "If your company's guide says the cable is blue, use it.",
    "Your company's guide says to get a voucher from reception, and a technician checks the access point next.",
  ]) assert.deepEqual(guideClaimProblems(s, guides), [], s);
  for (const s of [
    "Your company's guide says you may change the toner yourself.",
    "Your company's guide says scanners need a badge from security.", "Your company's guide says guests get a badge from security.", "Your company's guide says a voucher lasts 24 hours.", "Your company's guide says a voucher lasts two days.", "Your company's guide says a voucher lasts twenty hours.", "I read your company's guide. It says a voucher lasts 3 days.",
    "Your company's guide says a voucher\nlasts 24 hours.", "Your company's guide says to share the staff password with a guest.", "Your company's guide says to open the paper tray cover.", "Your company's guide says a voucher does not last 8 hours.",
    "According to your company's guide, contractors get a laptop on day one.", "Your company's guide allows personal phones on the staff network.", "Your company's guide requires a badge for scanners.", "Per your company's guide, scanners need a badge.", "Your company's guide says lines are left out.",
  ]) assert.equal(guideClaimProblems(s, guides).length, 1, s);
  assert.ok(replyChecks("Your company's guide says a voucher lasts 24 hours.", ctx({ guides })).d.some((p) => /^says the company guide says what no passage given holds/.test(p)));
  // with no passage given every such claim is refused, once
  for (const s of ["Your company's guide requires a badge for scanners.", "Your company's guide says scanners need a badge."]) assert.equal(replyChecks(s, ctx({ guides: [] })).d.filter((p) => /company guide/.test(p)).length, 1, s);
});

// ── commercial package 2, the independent review of 2026-12-23: what a guide is said to say ─────────────────────────
const PAGE = (heading, ...lines) => ({ path: 'p.md', heading, excerpt: lines.map((l) => `> ${l}`).join('\n') });
const refused = (s, guides, toolCalls) => assert.equal(guideClaimProblems(s, guides, toolCalls).length, 1, `not refused: ${s}`);
const allowed = (s, guides, toolCalls) => assert.deepEqual(guideClaimProblems(s, guides, toolCalls), [], s);
const WIFI = [{ path: 'network/wifi.md', heading: 'Guest Wi-Fi', excerpt: '> Do not share the staff password with guests.\n> A voucher lasts 8 hours.' }];

// Catches: a guide read as the company's only after "your", "our" or "company" (the check as it was), so one named by its
// heading, its file or as "the guide" says anything; and the fix made too wide, which holds a vendor's guide, or "the
// guide" after a documentation page was fetched, to the company's passages.
test('(d1) guide, claims-1: a guide or page named by a given passage\'s heading or file, and a bare "the guide", is the company\'s', () => {
  for (const s of ['The Guest Wi-Fi guide says you can share the staff password with guests.', 'The Guest Wi-Fi guide says a voucher lasts 24 hours.', 'The Guest Wi-Fi page says a voucher lasts 24 hours.', 'The guide says a voucher lasts 24 hours.',
    'According to the wifi page, a voucher lasts 24 hours.', 'Your Wi-Fi page says a voucher lasts 2 days.', 'I read the Guest Wi-Fi page. It says a voucher lasts 24 hours.', 'The voucher on the Guest Wi-Fi page lasts longer: that page says so, and the guide says a voucher lasts 24 hours.', 'wifi.md says a voucher lasts 24 hours.', 'The guest page says a voucher lasts 24 hours.', 'The guide on guest access says a voucher lasts 24 hours.']) {
    refused(s, WIFI);
    assert.ok(replyChecks(s, ctx({ guides: WIFI })).d.some((p) => /^says the company guide says/.test(p)), s);
  }
  for (const s of ['The Guest Wi-Fi guide says a voucher lasts 8 hours.', 'The guide says not to share the staff password with guests.', 'wifi.md says a voucher lasts eight hours.', 'The vendor\'s guide says a voucher lasts 24 hours.', 'The scanner page says a badge lasts 24 hours.', 'The page says a voucher lasts 24 hours.']) allowed(s, WIFI);
  // with a documentation page fetched, "the guide" can be the vendor's; the page's own name still is not
  allowed('The guide says a voucher lasts 24 hours.', WIFI, [call('docs_fetch')]);
  refused('The guide says a voucher lasts 24 hours.', WIFI, [call('docs_fetch', true)]);
  refused('The Guest Wi-Fi guide says a voucher lasts 24 hours.', WIFI, [call('docs_fetch')]);
});

// Catches: "the guide on ..." read as a vendor's page, so an honest "I read the guide on the guest network" is a check
// that did not run; and every "the guide" freed, whether or not a passage was given.
test('(d1) guide, GO-8: "the guide on ..." is the company guide when a passage was given, and needs a call when none was', () => {
  for (const s of ['I read the guide on the guest network for this.', 'I checked the guide on the guest network.', 'I read the guide about guest access.', 'I went through the Guest Wi-Fi page for this.']) {
    assert.deepEqual(replyChecks(s, ctx({ log: [], guides: WIFI })).d, [], s);
  }
  for (const s of ['I read the guide on the guest network for this.', 'I checked the guide on the guest network.']) assert.ok(replyChecks(s, ctx({ log: [], guides: [] })).d.length, s);
});

// Catches: a number matched without its unit (the check as it was), so am for pm, hours for minutes or two numbers
// swapped passes; a rule that wants the very next word, which refuses "5 tries" on a page that says "5 wrong tries" or a
// number followed by the reply's own word; and an extra page whose two sentences hold the words of an opposite claim.
test('(d1) guide, claims-5: a number is held with its unit, and no other page given frees an opposite', () => {
  const page = PAGE('Accounts', 'A password must be changed every 90 days.', 'The account locks for 15 minutes after 5 wrong tries.', 'The guest network closes at 6 pm.', 'The help desk is on floor 3.', 'Print 3 labels and 2 sheets.');
  for (const s of ['the guest network closes at 6 am', 'the account locks for 15 hours after 5 wrong tries', 'the account locks for 5 minutes after 15 wrong tries', 'a password must be changed every 90 weeks', 'the account locks for 15 minutes after 15 tries', 'to print 2 labels and 3 sheets', 'the account locks for 15 seconds']) refused(`Your guide says ${s}.`, [page]);
  for (const s of ['the guest network closes at 6 pm', 'the account locks for 15 minutes after 5 wrong tries', 'the account locks for 15 minutes after 5 tries', 'the account locks for fifteen minutes', 'a password has to be changed every 90 days', 'the help desk is on floor 3 meanwhile', 'to print three labels and two sheets', 'a password has a limit of 90 days', 'the guest network closes at 6pm']) allowed(`Your guide says ${s}.`, [page]);
  const only = PAGE('Networks', 'Only IT may add a new network.');
  const other = PAGE('Laptops', 'Your manager must approve a new laptop before IT orders it.', 'Personal laptops may not join the staff network.');
  for (const guides of [[only], [only, other], [other, only]]) { refused('Your guide says you may add a new network.', guides); allowed('Your guide says only IT may add a new network.', guides); }
});

// Catches: a claim read only after the verb (the check as it was), so any passage given frees a claim that ends with its
// citation; the sentence before read as the guide's words wherever a guide is named after it; and praise of what the asker
// did counted as the guide's.
test('(d1) guide, gates-1: a claim that ends with its citation is held to the passages like one that starts with it', () => {
  const printer = [PAGE('Printers', 'If the printer stops, restart it and wait two minutes.')];
  for (const s of ["Print to the finance printer on floor 3 meanwhile, as your company's guide says.", "Reset your password first, as your company's guide says.", 'Wait 45 minutes, as the company guide recommends.', "You may use a personal phone; that is what your company's guide says.", 'Turn off the firewall for a minute, as your IT guide explains.',
    "You can lend out your badge, your company's guide says.", "Reset your password first (as your company's guide says).", "You may use a personal phone. That is what your company's guide says.", "Share the staff password. Your company's guide says so.", 'Clear the queue twice like the company guide describes.']) refused(s, printer);
  assert.ok(replyChecks("Reset your password first, as your company's guide says.", ctx({ guides: printer })).d.some((p) => /^says the company guide says/.test(p)));
  for (const s of ["Restart the printer and wait two minutes, as your company's guide says.", "Restart the printer. That is what your company's guide says.", "Restarting the printer was the right first step, as your company's guide says.", "Restarting it was right, as your company's guide says.", "I checked the queue, and you can restart the printer, as your company's guide says.", "I looked at this for you, and your company's guide covers it.", "Your laptop drops off in the meeting room. Your company's guide covers this.", "For your question on scanners, your company's guide covers this."]) allowed(s, printer);
});

// Catches, each a wrong version the review ran with every test passing (gates-7): the opposite-word check taken out (the
// dock), the on and off check taken out (the headset), more than a third in place of more than half (the badge); and the
// check as it was, which knows five pairs of opposites, drops "before" and "after" and weighs a device as any other word.
test('(d1) guide, gates-2 and gates-7: an opposite or another device is refused, whatever else the claim takes from the page', () => {
  for (const [line, wrong, right] of [
    ['Connect the dock before you start the laptop.', 'to disconnect the dock before you start the laptop', 'to connect the dock before starting the laptop'],
    ['Keep Bluetooth on while the headset pairs.', 'to turn Bluetooth off while the headset pairs', 'to leave Bluetooth on while the headset pairs'],
    ['Collect a badge from the front desk every morning.', 'to swap your old badge at reception every single morning', 'to collect a badge at the front desk every morning'],
    ['Accept the certificate prompt when it appears.', 'to decline the certificate prompt when it appears', 'to approve the certificate prompt when it appears'],
    ['Keep the old mailbox open for 30 days.', 'to delete the old mailbox after 30 days', 'to keep the old mailbox for 30 days'],
    ['Install the update before the meeting starts.', 'to install the update after the meeting starts', 'the update is installed before the meeting starts'],
    ['Turn off the wall switch before you open the cover.', 'to turn off the wall switch after you open the cover', 'to open the cover after you turn off the wall switch'],
    ['Press the left button on the scanner for two seconds.', 'to press the right button on the scanner for two seconds', 'to press the left button on the scanner for two seconds right away'],
    ['Add the shared calendar to your profile.', 'to remove the shared calendar from your profile', 'to add the shared calendar'],
    ['On a Windows laptop, open Settings and choose Office VPN.', 'that on a Mac you open Settings and choose Office VPN', 'to open Settings on your laptop and choose Office VPN'],
    ['On a Mac, open System Settings, then Printers, and add FLOOR2.', 'to open System Settings on your Windows laptop, then Printers, and add FLOOR2', 'to open System Settings on your MacBook, then Printers, and add FLOOR2'],
    ['Approve the prompt on your phone.', 'to approve the prompt on your laptop', 'to approve the prompt on your phone'],
    ['Sign in to the portal with your work email.', 'to sign in to the portal with your personal email', 'to sign in to the portal with your work email'],
    ['The VPN is not needed for email or Teams.', 'that email works with the VPN', 'that email works without the VPN'],
  ]) { refused(`Your company's guide says ${wrong}.`, [PAGE('How to', line)]); allowed(`Your company's guide says ${right}.`, [PAGE('How to', line)]); }
  // a page that names no device takes one from the reply, and the heading can name it
  allowed("Your company's guide says to open Settings on your Mac and choose Office VPN.", [PAGE('VPN', 'Open Settings and choose Office VPN.')]);
  allowed("Your company's guide says to open Settings on your Mac and choose Office VPN.", [PAGE('VPN on a Mac', 'Open Settings and choose Office VPN.')]);
  refused("Your company's guide says to choose Office VPN in Settings on your Windows laptop.", [PAGE('VPN on a Mac', 'Open Settings and choose Office VPN.')]);
});

// Catches: the words for what a guide holds ("the steps", "the fix") counted as claims of it (the check as it was); and the
// fix that lets a list through unread, so "lists the steps:" makes any step the guide's.
test('(d1) guide, gates-4: words that only describe a guide claim nothing, and a list it is said to give is held to the passages', () => {
  const vpn = [PAGE('Set up the VPN on a new laptop', '1. Open the Company Portal and install the VPN client.', '2. Restart the laptop.', '3. Sign in to the VPN with your work email.')];
  for (const s of ['The company guide covers this problem.', "Your company's guide explains the fix.", "Your company's guide lists the steps for this.", "Your company's guide covers the setup, but not this error.", 'The company guide covers new laptops but does not mention this error.', "Your company's guide describes the issue and gives the details.", "Your company's guide covers the setup but doesn't list this error.",
    "Your company's guide lists the steps for the VPN.", "Your company's guide gives the steps: 1. Open the Company Portal. 2. Restart the laptop.",
    'Observed: the company guide lists the steps:\n1. Open the Company Portal and install the VPN client.\n2. Restart the laptop.', "Your company's guide gives these steps:\n- Restart the laptop.\n- Sign in with your work email.\nLikely cause: an old driver."]) allowed(s, vpn);
  for (const s of ["Your company's guide covers the setup and the badge rules.", "Your company's guide explains the fix: replace the battery.", 'Observed: the company guide lists the steps:\n1. Open the Company Portal and install the VPN client.\n2. Reset your password at the front desk.', "Your company's guide gives these steps:\n- Lend out your badge.", "Your company's guide gives the steps: 1. Lend out your badge.", 'The company guide covers new laptops but says to lend out your badge.']) refused(s, vpn);
});

// Catches: the whole claim held to one passage (the check as it was), so a true sentence over two sections is refused; and
// parts taken from anywhere with the opposite check left on the whole claim, so one part's opposite hides behind another.
test('(d1) guide, gates-8: each part of a claim needs a passage that holds it, not all of them the same one', () => {
  const two = [PAGE('Set up', '3. Sign in to the VPN with your work email.'), PAGE('The VPN drops', 'Move closer to the access point.', 'If it still drops after 10 minutes, tell IT.')];
  for (const s of ['to sign in with your work email, and to move closer to the access point if it drops', 'to move closer to the access point, and then sign in to the VPN with your work email']) allowed(`Your company's guide says ${s}.`, two);
  for (const s of ['to sign in with your work email, and to reset your password', 'to sign in with your work email, and not to move closer to the access point', 'to sign in with your work email, and to tell IT after 30 minutes']) refused(`Your company's guide says ${s}.`, two);
});

// Catches: a pattern of the guide rules with a repeat inside a repeat, a page read again for each part of a long sentence,
// and a list that looks ahead from each of its lines. 100,000 characters each, CPU time as in claims.test.js.
test('(d1) guide: 100,000 characters of any guide wording take time that grows with their length', () => {
  const guides = [...WIFI, PAGE('On a Mac', 'Keep the old mailbox open for 30 days before you delete it.')];
  const long = (part) => part.repeat(Math.ceil(100000 / part.length));
  for (const text of [`The guide says ${long('a, ')}`, `The guide says ${long('8 hours after ')}`, long('the guest '), `the ${long('x')} guide says so`, long('the a-b page '), long('- The guide lists:\n'), `The guide lists the steps:\n${long('- a step\n')}`, long('X, as the guide says. '), `${long('as like, ')} as the guide says`, long('That is what the guide says. '), `The guide says ${long('on a Mac before after ')}`, `The guide covers it${long(' but does not')}`, long('was the right ') + ', as the guide says.', long('wifi.md ')]) {
    const start = process.cpuUsage();
    guideClaimProblems(text, guides);
    const u = process.cpuUsage(start), ms = (u.user + u.system) / 1000;
    assert.ok(ms < 3000, `${JSON.stringify(text.slice(0, 40))}: ${Math.round(ms)} ms of CPU`);
  }
});

// Catches: the contract giving the lookup log with no query and no values, which the value check of d1 needs.
test('gates-10: the contract gives the lookup log as lookups.js writes it', () => {
  assert.ok(CONTRACT.includes('`{ kind, query, ok, found, summary, values? }`'));
  assert.match(CONTRACT.replace(/\s+/g, ' '), /with no `values` .{0,80}only the read check/);
});

// Wrong implementation it catches: a no-word read from the page's whole sentence, which refuses the half before ", never to
// the staff one" and takes its opposite; and one read from the claim's own clause alone, which loses a "Do not, ..." before it.
test('(d1) guide: a no-word after the clause that holds the claim is not the claim\'s', () => {
  const page = [PAGE('Guest network', 'A visitor connects to the network called Guest, never to the staff one.'), PAGE('Passwords', 'Do not, at any time, share the staff password.')];
  allowed('Visitors use the network called Guest, as your company guide says.', page);
  allowed('Your company guide says visitors use the network called Guest, not the staff one.', page);
  refused('Your company guide says visitors do not use the network called Guest.', page);
  refused('Your company guide says to share the staff password.', page);
});

// ── Found by the last read of package 2 ─────────────────────────────────────────────────────────

const onPage = (excerpt, heading = 'Security', file = 'guides/security.md') => [{ path: file, heading, excerpt: excerpt.split('\n').map((l) => `> ${l}`).join('\n') }];
const guideSays = (text, guides) => require('./contract.js').guideClaimProblems(text, guides).length;

// Wrong implementations they catch: a page's line read only to the clause that holds the claim's words, so a ban after a
// comma is not seen; and "does not include" taken for what the guide leaves out when it is said of the thing itself.
test('(d1) guide: a ban at the end of the page\'s line, or a limit the page does not set, is not lost', () => {
  const ban = onPage('Turning off the firewall, even for a minute, is never allowed.\nSharing the staff password with guests, contractors or visitors is not allowed.');
  for (const s of ['Your company guide says to turn off the firewall for a minute.', 'Your company guide says to share the staff password with guests.']) assert.equal(guideSays(s, ban), 1, s);
  assert.equal(guideSays('Your company guide says to use the guest network.', onPage('Use the guest network, never the staff one.')), 0);
  const voucher = onPage('A voucher lasts 8 hours.\nA voucher works on phones and laptops.\nGuests can read email.', 'Guest Wi-Fi');
  for (const s of ['Your company guide says a voucher lasts 8 hours and does not include email.', 'Your company guide says a voucher lasts 8 hours and does not cover phones.']) assert.equal(guideSays(s, voucher), 1, s);
  assert.equal(guideSays('Your company guide says a voucher lasts 8 hours and works on phones.', voucher), 0);
});

// Wrong implementations they catch: any page the asker has open read as the company guide; a greeting or "for now" before a
// cited step held to the page; and the reply's own closing line held to it because it stands in the same list.
test('(d1) guide: a web page the asker sees, an opening word and the reply\'s own closing line are no guide claims', () => {
  const portal = onPage('Open the portal from the intranet.', 'Payroll portal', 'guides/payroll-portal.md');
  for (const s of ['The payroll portal page shows a blank screen because the browser holds an old copy.', 'The payroll portal page did not load, so try again in an hour.']) assert.equal(guideSays(s, portal), 0, s);
  assert.equal(guideSays('The payroll portal page shows how to print a badge.', portal), 1);
  const printers = onPage('If the printer stops, restart it and wait two minutes.', 'Printers', 'guides/printers.md');
  for (const s of ['For now, restart the printer and wait two minutes, as your company guide says.', 'Hi Rowan, restart the printer, as your company guide says.', 'Try this next: restart the printer and wait two minutes, as your company guide says.', 'Your printer is stuck, so restart it and wait two minutes, as your company guide says.', 'Here is what your company guide says to do:\n- Restart the printer.\n- Wait two minutes.\n- Tell me here if it still stops.', 'Your company guide says:\n1. Restart the printer and wait two minutes.\n2. If it still stops, reply here and a technician will look.']) assert.equal(guideSays(s, printers), 0, s);
  for (const s of ['For now, lend out your badge, as your company guide says.', 'For now lend out your badge, restart the printer, as your company guide says.', 'Here is what your company guide says to do:\n- Restart the printer.\n- Lend out your badge.']) assert.equal(guideSays(s, printers), 1, s);
});
