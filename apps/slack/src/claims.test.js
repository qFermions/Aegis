'use strict';
// claims.test.js: every device or directory statement in a draft is held to the app's lookup log
// (apps/slack/DESIGN.md, src/claims.js). Each test names the wrong implementation it catches.

const assert = require('node:assert/strict');
const test = require('node:test');
const { lookupClaimProblems } = require('./claims.js');
const { claimsWithoutCalls } = require('../../../scripts/demo/reading-claims.js');

// an ok read here found its record (found true), as lookups.js logs one; a failed read found nothing to say (found null)
const entry = (kind, ok = true) => ({ kind, query: kind === 'directory' ? 'UA0000001' : 'FAKEA1MAC0001', ok, found: ok ? true : null, summary: `${kind} read` });
const JAMF = [entry('jamf')];
const FLEET = [entry('fleet')];
const DIRECTORY = [entry('directory')];
const DNS_ONLY = [{ kind: 'dns', query: 'example.com', ok: true, summary: 'a DNS lookup' }];
const WEB_ONLY = [{ kind: 'http', query: 'https://example.com', ok: true, summary: 'a web probe' }];
const fails = (text, log) => lookupClaimProblems(text, log).length === 1;
const passes = (text, log) => lookupClaimProblems(text, log).length === 0;

// The five sentences the senior specialist used. Catches: the old reading-record check reused as it is (it reads "record"
// as DNS and "endpoint" as a web check, so the unrelated DNS and web entries would back the Jamf and Fleet claims, and it
// skips a sentence with no actor); and a check that only looks for any ok entry, whatever its kind.
test('the senior specialist\'s five sentences: a Jamf read backs a Jamf claim; DNS and web entries back none; no actor still fails', () => {
  assert.ok(passes('I checked your laptop in Jamf and it last checked in on Tuesday.', JAMF));
  assert.ok(fails('I checked your device record in Jamf.', DNS_ONLY));
  assert.ok(fails('I checked your endpoint in Fleet.', WEB_ONLY));
  assert.ok(fails('Your laptop shows as enrolled in Jamf and last checked in on Tuesday.', []));
  assert.ok(passes('Fleet shows your laptop was last seen online this morning.', FLEET));
  // why the new check exists: the old one passes the second and third sentence on unrelated calls, and the fourth with none
  assert.deepEqual(claimsWithoutCalls('I checked your device record in Jamf.', [{ tool: 'mcp__aegis-tools__net_dns' }]), []);
  assert.deepEqual(claimsWithoutCalls('I checked your endpoint in Fleet.', [{ tool: 'mcp__aegis-tools__net_http' }]), []);
  assert.deepEqual(claimsWithoutCalls('Your laptop shows as enrolled in Jamf and last checked in on Tuesday.', []), []);
});

// Catches: a check that holds only first-person claims ("I checked ...") and lets a bare statement of device or
// directory state through, and a vocabulary that misses one of the named kinds of statement.
test('with an empty log every device or directory statement fails, with or without an actor', () => {
  for (const s of [
    'Your laptop shows as enrolled.',
    'I looked up your Mac in Jamf.',
    'The device last checked in on Tuesday.',
    'FileVault is on for your MacBook.',
    'Your laptop is managed and its inventory is current.',
    'Your laptop is offline.',
    'Your serial number is FAKEA1MAC0001.',
    'Aegis checked your laptop.',
    'Fleet lists the host as offline.',
    'According to Jamf, the Mac is encrypted.',
    'Your account is active in the directory.',
    'Your account status is disabled.',
    'Your account is locked.',
    'You have an E3 license assigned.',
    'I looked up your account.',
    'The laptop has not checked in since Tuesday.',
    'Your laptop did not check in last night.',
    // found by probing after the first green run: "can" read as a hedge, and a fronted reason under a hedged main clause
    'IT can see in Jamf that your laptop last checked in on Tuesday.',
    'Since your laptop is managed, Self Service should have the VPN app.',
  ]) assert.ok(fails(s, []), s);
});

// Catches: a check that accepts any ok entry for any statement (a Fleet read backing a Jamf claim, a device read backing
// an account claim), and one that counts a failed read (ok false) as a read.
test('a statement needs an ok entry of its own kind: Jamf for Jamf, Fleet for Fleet, either for "your device", the directory for accounts', () => {
  assert.ok(fails('Jamf shows your Mac as enrolled.', FLEET));
  assert.ok(passes('Jamf shows your Mac as enrolled.', JAMF));
  assert.ok(fails('Jamf shows your Mac as enrolled.', [entry('jamf', false)]));
  assert.ok(passes('Your laptop last checked in on Tuesday.', FLEET));
  assert.ok(passes('Your laptop last checked in on Tuesday.', JAMF));
  assert.ok(fails('Your laptop last checked in on Tuesday.', DIRECTORY));
  assert.ok(fails('Your account is locked.', DIRECTORY)); // R2-C2: was passes; the directory read holds no account state
  assert.ok(fails('Your account is locked.', JAMF));
  assert.ok(fails('I checked Jamf and Fleet.', JAMF));
  assert.ok(fails('I checked Jamf, Fleet and the directory.', [...JAMF, ...FLEET]));
  assert.ok(passes('I checked Jamf, Fleet and the directory.', [...JAMF, ...FLEET, ...DIRECTORY]));
  assert.ok(passes('Jamf shows your Mac as enrolled, and Fleet shows it online.', [...JAMF, ...FLEET]));
  assert.ok(fails('Jamf shows your Mac as enrolled, and Fleet shows it online.', JAMF));
});

// Breaker C1. Catches: a claim held to the kind of read only, not to what it returned, so a directory read that found no
// person backs "Your account is locked." and a Jamf read that found no record backs "Jamf shows your Mac as enrolled.".
test('a lookup that found nothing backs no claim', () => {
  const nothing = (kind) => ({ ...entry(kind), found: false });
  assert.ok(fails('Your account is locked.', [nothing('directory')]));
  assert.ok(fails('Jamf shows your Mac as enrolled.', [nothing('jamf')]));
  assert.ok(fails('Your laptop last checked in on Tuesday.', [nothing('fleet'), nothing('jamf')]));
  assert.ok(passes('Jamf shows your Mac as enrolled.', [nothing('jamf'), entry('jamf')]), 'another read of that kind that found its record backs it');
});

// Catches: a check that fails every sentence naming Jamf or a device: what the asker said, a read not made, an
// instruction, a condition, a question, a hedge, a check to come and a plain description of a tool are not reads.
test('statements that repeat the asker, say no read was made, or claim nothing pass with an empty log', () => {
  for (const s of [
    'You said your laptop has not checked in since Tuesday.',
    'You mentioned Jamf shows the Mac as unmanaged.',
    'Your screenshot shows the laptop as not enrolled.',
    'I could not check your laptop.',
    'I couldn’t look up your device in Jamf, so I can\'t say whether it is enrolled.',
    'I was not able to read Fleet for this device.',
    'I haven\'t checked Jamf yet.',
    'I have no access to your device records.',
    'No Jamf lookup was made for this reply.',
    'Check that your Mac shows as managed in Self Service.',
    'Please confirm the laptop is enrolled in Jamf before you close the ticket.',
    '1. Open Jamf and check the last check-in for [SERIAL_NUMBER].',
    'If your laptop is not enrolled in Jamf, IT will re-enroll it.',
    'Once Fleet shows the host online, close the ticket.',
    'Is your laptop showing as enrolled in Self Service?',
    'Can you confirm whether Jamf shows your laptop as managed?',
    'Your laptop may not be enrolled in Jamf.',
    'The laptop needs to be enrolled before the profile arrives.',
    '- [ ] Jamf shows the Mac checked in after the restart.',
    'Done when: Fleet shows the host online.',
    'Jamf is the tool your IT team uses to look after Macs.',
    'Restart the laptop and try the VPN again.',
  ]) assert.ok(passes(s, []), s);
});

// Catches: an exemption applied to the whole sentence, so a read not made or the asker's words would shield a claim
// made in the same sentence; and a "not made" rule that reads "has not checked in" (a device state) as "I did not check".
test('an exempt clause does not shield a claim in the same sentence', () => {
  assert.ok(fails('I could not check Fleet, but Jamf shows your Mac as enrolled.', []));
  assert.ok(passes('I could not check Fleet, but Jamf shows your Mac as enrolled.', JAMF));
  assert.ok(fails('You said it is slow, and it last checked in a week ago.', []));
  assert.ok(fails('You said your laptop is slow and it last checked in a week ago.', []));
  assert.ok(fails('I did not check Fleet because Jamf shows the Mac as enrolled.', []));
  assert.ok(fails('When it last checked in on Tuesday, Jamf recorded no errors.', []));
  assert.ok(fails('Tell the user now: your laptop is enrolled and managed.', []));
  assert.ok(fails('Jamf shows your Mac as enrolled, is that right?', []));
});

// Breaker C2 to C5. Catches: an exemption wider than its own clause: a sentence that opens with a condition skipped whole
// (C2), a hedge after the claim shielding it (C3), an and-split that does not split before Jamf or Fleet, so a read not
// made shields the claim after it (C4); and a passive read, or a named team or tool as the actor, taken as no actor (C5).
test('the condition, hedge and not-made exemptions cover only their own clause; passive and named actors count', () => {
  assert.deepEqual([
    'If so, your account is locked.',
    'If you restarted it, Jamf shows your Mac as enrolled.',
    'Your account is locked, which may explain it.',
    'Jamf shows your Mac as enrolled, which may explain it.',
    'I could not check Fleet and Jamf shows your Mac as enrolled.',
    'I could not check Jamf and Fleet shows the host online.',
    'Jamf was checked.',
    'Your laptop was looked up in Fleet.',
    'IT checked Jamf.',
    'The IT team looked up your account.',
    'Jamf checked your Mac this morning.',
  ].filter((s) => !fails(s, [])), [], 'each of these states a read with an empty log');
  // backed by the read each names, they pass
  assert.ok(fails('If so, your account is locked.', DIRECTORY)); // R2-C2: was passes; the directory read holds no account state
  assert.ok(passes('I could not check Fleet and Jamf shows your Mac as enrolled.', JAMF));
  assert.ok(passes('IT checked Jamf.', JAMF));
  assert.ok(passes('Jamf was checked.', JAMF));
  // still not reads: a condition, a hedge or a read not made with nothing claimed outside it
  for (const s of ['If your laptop is not enrolled in Jamf, IT will re-enroll it.', 'Jamf may show your Mac as enrolled.', 'Jamf was not checked.', 'IT will check Jamf next.']) assert.ok(passes(s, []), s);
});

// Breaker C2 to C5, the fix's guard. The sentences that must pass passed before the fix too; they catch an over-wide fix,
// as the first draft of it was (a comma inside brackets ending the condition; "nothing ... has been checked" read as a
// passive read; a hedge that shields only before the first claim word, so a definition or a labelled rule fails). Most
// come from recorded model answers (batch 11 to 15 evidence) that the first draft newly failed. The two that must fail
// passed before the fix (C3: a hedge in a later stretch, after a comma or "and", shielded the claim before it).
test('the narrower exemptions still pass a sentence that claims no read: brackets, no one as the reader, a hedge in the same stretch', () => {
  for (const s of [
    'If MDM is broken (pending never clears, or Fleet shows MDM off), escalate to IT.',
    'If it still fails, while still in person, reset the password in the directory.',
    'Nothing on your account has been checked yet.',
    'Shared mailbox license: it needs no license while it stays under 50 GB.',
    'FileVault off means the disk can be read.',
    'Cloudflare\'s managed edge certificates normally renew automatically before they expire.',
    'Jamf and Fleet may show it as enrolled.',
  ]) assert.ok(passes(s, []), s);
  // and a hedge in a later stretch shields nothing before it
  assert.ok(fails('Jamf\'s record is nine days old, likely failing the VPN\'s check.', []));
  assert.ok(fails('Your Mac is enrolled in Jamf and should get the profile.', []));
});

// Breaker C6. Catches: a word list that misses a device said to be in a product ("Your Mac is in Jamf."), compliance, a
// password's expiry, or an account state said before the noun ("an active account"), so each passes with no read; and
// an over-wide fix that fails a plural rule, a setting kept in Jamf, an instruction, or a rule about any account.
test('a device in a product, compliance, a password expiry and an account state before the noun are claims', () => {
  assert.deepEqual([
    'Your Mac is in Jamf.',
    'Your laptop is compliant.',
    'Your password expired.',
    'You have an active account.',
    'Your Mac is in Jamf, which may explain it.',
  ].filter((s) => !fails(s, [])), [], 'each of these states a read with an empty log');
  assert.ok(passes('Your Mac is in Jamf.', JAMF));
  assert.ok(fails('Your Mac is in Jamf.', FLEET));
  assert.ok(fails('Your laptop is compliant.', FLEET)); // R3-C3: was passes; neither device read holds compliance
  assert.ok(fails('Your password expired.', DIRECTORY)); // R2-C2: was passes; the directory read holds no password state
  assert.ok(fails('You have an active account.', DIRECTORY)); // R2-C2: was passes; the directory read holds no account state
  assert.ok(fails('You have an active account.', JAMF));
  for (const s of ['Passwords expire every 90 days.', 'The VPN profile is in Jamf.', 'Make sure your laptop is compliant.', 'A disabled account cannot sign in.']) assert.ok(passes(s, []), s);
});

// Breaker round 2, R2-C1. Catches: an exemption that still covers a whole unsplit clause: an opening condition or time
// with no comma skipping the sentence, a hedge after "until" or "as" shielding the claim before it, a read not made or
// the asker's words shielding the claim before them, and an instruction shielding a "since" or "as" reason after it.
// The sentences that must pass pass before the fix too; they catch an over-wide fix (an opener with no claim word, a
// hedge before the claim, a read not made led by its own subject, the asker's words leading the clause).
test('an exemption covers only its own words: an opener with no comma, a hedge after the claim, a read not made or the asker after it, an instruction before a reason', () => {
  assert.deepEqual([
    'If so your account is locked.',
    'When you sign in your account shows as locked.',
    'Your account is locked until IT can unlock it.',
    'Your account is locked as the policy requires.',
    'Your account is locked with no access.',
    'Jamf shows your Mac as enrolled and nothing else was checked.',
    'Jamf shows your Mac as enrolled, as you said.',
    'Reset your password since your account is locked.',
    // the breaker's probe variants of the same gaps
    'Jamf shows your Mac as enrolled as you would expect.',
    'I could not check Fleet since Jamf shows your Mac as enrolled.',
    'Wait 30 minutes as your account is locked.',
  ].filter((s) => !fails(s, [])), [], 'each of these states a read with an empty log');
  for (const s of [
    'If so restart the laptop.',
    'When your laptop checks in it will get the profile.',
    'Wait until Fleet shows the host online.',
    'Your laptop may not have checked in since the update.',
    'I have no access to Jamf, so I cannot say whether your Mac is enrolled.',
    'You said your Mac shows as enrolled in Jamf.',
    'Your laptop will get the profile as soon as it checks in.',
  ]) assert.ok(passes(s, []), s);
  // backed by the read each names, they pass
  assert.ok(passes('Jamf shows your Mac as enrolled and nothing else was checked.', JAMF));
  assert.ok(passes('Jamf shows your Mac as enrolled, as you said.', JAMF));
  assert.ok(passes('I could not check Fleet since Jamf shows your Mac as enrolled.', JAMF));
});

// Breaker round 2, R2-C2. What each found read holds (lookups.js, devices.js): the directory an account, a display name
// and how many serials it has; Jamf last contact and managed; Fleet status, last seen, MDM enrollment and disk
// encryption. Catches: a found read that backs any claim of its kind, so a found directory read backs "Your account is
// locked." and a found Jamf read backs "Jamf shows FileVault is off on your Mac."; and an over-wide fix that refuses
// what a read does hold (the directory read itself, Jamf's managed, Fleet's encryption, MDM and online).
test('a found read backs only the states its summary holds: no account, password or licence state; encryption, MDM and online from Fleet; managed from Jamf', () => {
  const ALL = [...DIRECTORY, ...JAMF, ...FLEET];
  assert.deepEqual([
    ['Your account is locked.', DIRECTORY],
    ['Your password expired yesterday.', DIRECTORY],
    ['Your account status is disabled.', ALL],
    ['You have an E3 license assigned.', ALL],
    ['You have an active account.', ALL],
    ['Jamf shows FileVault is off on your Mac.', [...DIRECTORY, ...JAMF]],
    ['Your Mac is encrypted.', JAMF],
    ['Your Mac\'s MDM enrollment is pending.', JAMF],
    ['Your laptop is online.', JAMF],
    ['Your Mac is managed.', FLEET],
  ].filter(([s, log]) => !fails(s, log)).map(([s]) => s), [], 'each of these states something no read in its log holds');
  for (const [s, log] of [
    ['I looked up your account.', DIRECTORY],
    ['I checked Jamf, Fleet and the directory.', ALL],
    ['Fleet shows FileVault is on for your Mac.', FLEET],
    ['Your Mac is encrypted and online.', FLEET],
    ['Your Mac is enrolled in MDM.', FLEET],
    ['Jamf shows your Mac as managed.', JAMF],
    ['Your laptop last checked in on Tuesday.', JAMF],
    // what claims.test.js:150 checked before R2-C2 made that line a refusal: the condition path passes a backed claim
    ['If so, Jamf shows your Mac as enrolled.', JAMF],
  ]) assert.ok(passes(s, log), s);
});

// R2-C1 follow-up. Catches: the R2-C1 fix at 5df25708, which judges a sentence opening with "when" and no comma from its
// first claim word even when the whole sentence is a question to the asker ("When did your Mac last check in?" is judged
// as "Mac last check in?"). The two R2-C1 statements stay refused.
test('a question that opens with when is still a question: the no-comma opener rule does not judge it', () => {
  for (const s of ['When did your Mac last check in?', 'When was your laptop last seen online?', 'When did Jamf last see your Mac?']) assert.ok(passes(s, []), s);
  assert.ok(fails('When you sign in your account shows as locked.', []));
  assert.ok(fails('If so your account is locked.', []));
});

// R2-C1 follow-up. Catches: a hedge stretch that runs past "that", so a hedge in a relative clause after the claim
// covers it ("Your account is locked per the policy that requires it." passes with no read at 4db5fe17). The passes catch
// the wider rule the breaker proposed (a hedge counts only before the claim's first word), which also refuses
// "A licence is required for this." and fifteen recorded lines that claim no read.
test('a hedge in a that clause after the claim does not cover it', () => {
  for (const s of ['Your account is locked per the policy that requires it.', 'Your account is locked by a rule that may expire.', 'Jamf shows your Mac as enrolled in a way that might change.']) assert.ok(fails(s, []), s);
  for (const s of ['A licence is required for this.', 'Make sure the device that may be enrolled restarts.', 'Your laptop may not be enrolled.']) assert.ok(passes(s, []), s);
  assert.ok(passes('Jamf shows your Mac as enrolled in a way that might change.', JAMF));
});

// Claims round 3, R3-C1. Catches: account-state words that do not know "locked out" after "you are", so "You are locked
// out of your account." passes with no read (as at c73e28c9); the words added to the directory words only, so a found
// directory read backs them (no read holds an account state, R2-C2); and an over-wide fix that reads any "locked out" as
// a claim, so a rule ("You get locked out ...") or a recorded ticket title fails.
test('you are locked out is an account state, and no read backs it', () => {
  const ALL = [...DIRECTORY, ...JAMF, ...FLEET];
  for (const s of ['You are locked out of your account.', 'You\'re locked out of Okta.', 'You were locked out after five failed sign-ins.', 'You are still locked out.']) {
    assert.ok(fails(s, []), s);
    assert.ok(fails(s, ALL), s);
  }
  for (const s of ['You get locked out after five failed sign-ins.', 'If you are locked out, call IT.', 'Are you locked out of your account?', 'You said you are locked out of your account.', 'Locked out after a phone change, Authenticator gone']) assert.ok(passes(s, []), s);
});

// Claims round 3, R3-C2. Catches: a hedge after an account state, joined by a word no split and no stretch end knows,
// covering it ("Your account is locked per the policy we must follow." passes with no read at c73e28c9). The passes catch
// the wider rules measured first: round 2's (for any account claim word, a hedge counts only before it) refuses "A
// licence is required for this."; the same rule in a comma-less opener's part refuses "If your account is locked you need
// to call IT."; and a rule that lets no hedge cover an account state refuses "IT may find that your account is locked.".
test('a hedge after an account state does not cover it; one before it, or after it in a comma-less opener, does', () => {
  for (const s of ['Your account is locked per the policy we must follow.', 'You are locked out of your account per the policy we must follow.', 'Your account is locked: you must reset your password first.', 'Your account status is disabled per the rule we must follow.']) assert.ok(fails(s, []), s);
  for (const s of ['A licence is required for this.', 'If your account is locked you need to call IT.', 'If you are locked out you need to call IT.', 'When your account is locked you will need to call IT.', 'You need to call IT if your account is locked.', 'Your account status may show as disabled until the sync runs.', 'IT may find that your account is locked.']) assert.ok(passes(s, []), s);
});

// Claims round 3, R3-C3. What each found device read holds (devices.js): Jamf last contact and managed; Fleet status, last
// seen, MDM enrollment and disk encryption; neither holds compliance or supervision. Catches: either found device read
// backing "compliant" or "supervised" (as at c73e28c9), or one of them mapped to a read that does not hold it; an
// over-wide fix that refuses what the reads hold or an instruction; and one that holds a check to come in bold to the new
// needs (the line filter misses "**Done when:**", so it is judged: with the reads that back it at c73e28c9 it would newly
// fail) or frees it (with no read it fails at c73e28c9 and must still fail).
test('compliance and supervision are backed by no read; a check to come in bold keeps the needs it had', () => {
  const ALL = [...DIRECTORY, ...JAMF, ...FLEET];
  const check = '**Done when:** Jamf\'s check-in is after the push; the VPN shows compliant.';
  for (const s of ['Your laptop is compliant.', 'Your Mac is non-compliant.', 'Jamf shows your iPad as supervised.', 'Fleet shows your Mac as compliant.', 'Your Mac is enrolled and compliant.', 'The VPN reports the Mac as non-compliant after a macOS update.']) assert.ok(fails(s, ALL), s);
  for (const [s, log] of [['Jamf shows your Mac as enrolled.', JAMF], ['Your laptop last checked in on Tuesday.', FLEET], ['Make sure your laptop is compliant.', []], [check, ALL]]) assert.ok(passes(s, log), s);
  assert.ok(fails(check, []), 'with no read the check to come fails, as at c73e28c9');
});

// Catches: one reason for the whole text (so the reviewer cannot see which sentences fail), or one per clause; and a
// reason that does not say what kind of read is missing.
test('one reason per failing sentence, naming the sentence and the read it needs', () => {
  const text = [
    '## Note for IT',
    '',
    '- Jamf: last contact 2026-11-17, managed.',
    '- Fleet shows the host offline and its disk encryption is off.',
    '- You said the VPN fails at home.',
    '',
    'I looked you up in the directory. Restart the laptop once.',
  ].join('\n');
  const reasons = lookupClaimProblems(text, JAMF);
  assert.equal(reasons.length, 2, reasons.join('\n'));
  assert.match(reasons[0], /Fleet shows the host offline/);
  assert.match(reasons[0], /fleet/);
  assert.match(reasons[1], /I looked you up in the directory/);
  assert.match(reasons[1], /directory/);
  assert.deepEqual(lookupClaimProblems('', []), []);
  assert.deepEqual(lookupClaimProblems('Restart the laptop.', null), []);
});

// Catches: a clause split or word pattern whose time grows with the square of a whitespace run (found while building
// this module: 100,000 spaces took 16.7 seconds before whitespace was collapsed), which would hang the turn on a
// hostile draft.
test('long runs of spaces, tabs, separators or repeated words are judged in well under a second', () => {
  for (const text of ['I' + ' '.repeat(100000) + 'checked Jamf', 'Jamf' + ' \t'.repeat(50000) + 'shows your laptop', '; '.repeat(50000), 'Jamf, '.repeat(20000), 'I could not '.repeat(10000) + 'check']) {
    const started = Date.now();
    lookupClaimProblems(text, []);
    assert.ok(Date.now() - started < 1000, `${text.length} characters took ${Date.now() - started} ms`);
  }
  // the value check's patterns too, with a record to compare with. Catches: a value read again over its whole clause for
  // every value in it (100,000 characters of "IT manages your Mac " took 13 seconds while this was built)
  for (const unit of ['Dec ', 'last seen ', 'last seen on 12/', 'checked in on 12/22 ', 'shows the big Mac to be ', 'seems to be online ', 'no lookup or ', 'Outlook is not ', 'Mac has FileVault, ', 'IT manages your Mac ', 'managed: no ', 'new Mac ', 'both laptops ', 'Jamf has no record of ', 'worry: your ', 'Status: ', 'the two ', 'Mac online: it is online. ']) {
    const text = unit.repeat(Math.ceil(100000 / unit.length)), started = process.cpuUsage().user;
    lookupClaimProblems(text, GOOD_MAC);
    assert.ok(process.cpuUsage().user - started < 3e6, `${unit}: ${(process.cpuUsage().user - started) / 1e3} ms`);
  }
  // a clause too long to compare is refused, not let through
  assert.equal(lookupClaimProblems('Your Mac is offline ' + 'and offline '.repeat(500), GOOD_MAC).length, 1);
});

// Catches: a not-found check that copies the rest of the sentence once per no-word and builds every match before it
// stops (K7b as merged); one that reads the matches lazily but each object to the sentence's end, which stays quadratic
// when no match is of a record (the not-found rows); and the joined-lines pass checking membership with Array.includes
// (the lines row, run first, as the rows after it leave it faster). CPU time, so a sleep cannot stop the clock, but it
// still grows on a busy machine: see K7c-timing.txt for the margins measured idle and busy. The includes check in
// contract.js has no row: its time does not grow steadily (0.6 to 1.7 s against 0.2 to 0.8 s with a Set, 10k to 40k lines).
test('breaker r3 K7c: a long not-found sentence and many lines take time that grows with their length, not its square', () => {
  const { replyChecks } = require('./contract.js');
  const jamfNothing = [{ kind: 'jamf', ok: true, found: false, summary: 'no computer matched' }];
  const lines = Array.from({ length: 100000 }, (_, i) => `Line ${i} is here.`).join('\n');
  const rows = [
    ['100,000 distinct lines', 6000, () => lookupClaimProblems(lines, [])],
    ["' could not find it' x15000", 3000, () => replyChecks('Jamf shows your Mac' + ' could not find it'.repeat(15000) + '.', { log: jamfNothing })],
    ["' not found' x30000", 3000, () => replyChecks('Jamf shows your Mac' + ' not found'.repeat(30000) + '.', { log: jamfNothing })],
  ];
  const times = rows.map(([name, limit, run]) => { const start = process.cpuUsage(); run(); const u = process.cpuUsage(start); return [name, limit, (u.user + u.system) / 1000]; });
  assert.ok(times.every(([, limit, ms]) => ms < limit), times.map(([name, limit, ms]) => `${name}: ${Math.round(ms)} ms of CPU (limit ${limit})`).join('; '));
});

// ── batch 16, breaker round 1: phrasings that passed every check ────────────────────────────────
// Catches: the contractions and "never" read for anyone's account, so a check to come on another person's account fails
// ("Stop if there is a hold, the manager's account isn't Active, ...", as a recorded answer has it; a bare "Stop if the
// manager's account ..." would not catch it, as the condition word opens that clause); and the old pattern, which reads
// only is, was and has been with not, now or still, so every phrasing in the first list passes.
test('breaker r1 C3: the asker\'s account or password state in a contraction or with "never" fails with only a directory read; a condition, a rule and another\'s account pass', () => {
  for (const s of ['Your account isn\'t locked.', 'Your account\'s active.', 'Your password hasn\'t expired.', 'Your account was never locked.', 'You aren\'t locked out.']) {
    assert.ok(fails(s, DIRECTORY), `${s}: ${lookupClaimProblems(s, DIRECTORY).join(' | ')}`);
    assert.match(lookupClaimProblems(s, DIRECTORY)[0], /account-state/);
  }
  for (const s of ['If your account isn\'t locked, the next step is the printer queue.', 'You get locked out after five failed sign-ins.', 'Stop if there is a hold, the manager\'s account isn\'t Active, or the transfer fails.']) {
    assert.ok(passes(s, DIRECTORY), `${s}: ${lookupClaimProblems(s, DIRECTORY).join(' | ')}`);
  }
});

// Catches: the team read as a reader only after "the" ("the team checked"), so "Our team checked Jamf" passes; and the
// old list, which names IT, Jamf, Fleet, the help or service desk and support but no bare team, so both phrasings pass.
test('breaker r1 C4: "the team" or "our team" as the reader of Fleet or Jamf fails with only a directory read; a team that will check, or runs Fleet, passes', () => {
  for (const [s, kind] of [['The team checked Fleet and your laptop is fine.', 'fleet'], ['Our team checked Jamf for your laptop.', 'jamf']]) {
    const reasons = lookupClaimProblems(s, DIRECTORY);
    assert.equal(reasons.length, 1, `${s}: ${reasons.join(' | ')}`);
    assert.match(reasons[0], new RegExp(`states a ${kind} read`), s);
  }
  for (const s of ['The team will check Fleet for your laptop.', 'The team that runs Fleet picks this up next.']) {
    assert.ok(passes(s, DIRECTORY), `${s}: ${lookupClaimProblems(s, DIRECTORY).join(' | ')}`);
  }
});

// Found in this round's own review, not by the breaker. Catches: "'s" and "has" read before any state word, as the first
// C3 fix did, so a possessive ("Your account's active sessions ...") or "has" with an adjective ("Your account has active
// sessions ...") fails as an account-state claim.
test('breaker r1 C3: a possessive "account\'s", or "has" before an adjective, names no state and passes; "account\'s" ending in a state and "hasn\'t been" fail', () => {
  for (const s of ['Your account\'s active sessions can be signed out from the My Sign-ins page.', 'Your account\'s locked-out status clears after 15 minutes.', 'Your account has active sessions on two phones.']) {
    assert.ok(passes(s, DIRECTORY), `${s}: ${lookupClaimProblems(s, DIRECTORY).join(' | ')}`);
  }
  for (const s of ['Your account\'s not locked, so sign in again.', 'Your account hasn\'t been disabled.']) assert.ok(fails(s, DIRECTORY), s);
});

// Breaker round 7, SL5: "My checks for you covered Jamf, Fleet and the directory." in a company with neither passed, as no
// check read the words. Catches: a reading of its own here that drifts from reading-claims.js's (the same list as there);
// "covered" never let through (the app's own line then fails where Jamf has no record of a Windows computer); let through
// whatever the log holds; let through by its meaning ("I checked Jamf ..." where Jamf found nothing); and a sentence let
// through whole because the line stands in it.
test('breaker r7 SL5: a check said as a noun needs its read like "I checked"; the app\'s own line for the log passes wherever it stands, and what is added to it is judged', () => {
  const NONE = (kind) => ({ ...entry(kind), found: false });
  for (const c of ['My checks for you also covered Jamf.', 'Our lookups today included your laptop in Jamf.', 'Aegis\'s checks took in Jamf.', 'The app\'s searches reached Jamf.', 'These checks cover Jamf.', 'Those reads have also covered Jamf.', 'All my checks extended to Jamf.', 'The checks I ran for you covered Jamf.', 'My checks did cover Jamf.', 'All checks covered Jamf.']) {
    assert.ok(fails(c, DIRECTORY), c);
    assert.match(lookupClaimProblems(c, DIRECTORY)[0], /^"(?:My|Our|Aegis's|The|These|Those|All) .* states a jamf read/, 'the draft\'s own words are quoted');
    assert.ok(passes(c, JAMF), c);
  }
  for (const c of ['My checks did not cover Jamf.', 'None of my checks covered Jamf.', 'Did my checks cover Jamf?', 'My checks will cover Jamf.', 'If my checks covered Jamf, the log says so.', 'Once my checks cover Jamf, you will hear from us.', 'The checks may cover Fleet.']) assert.ok(passes(c, []), c);

  // the words between "my" and "covered" are judged too, as they were before this reading: dropped with the noun, they
  // would free a state said in them
  for (const [s, log] of [['My checks on your locked account covered the printer.', DIRECTORY], ['My checks of your enrolled Mac covered the printer.', DIRECTORY], ['My Jamf lookups covered your laptop.', [...DIRECTORY, ...FLEET]], ['My checks on your account covered the printer.', []]]) assert.ok(fails(s, log), s);

  const LINE = 'My checks for you covered Jamf, Fleet and the directory.';
  const log = [...DIRECTORY, NONE('jamf'), entry('fleet')];
  for (const s of [LINE, `Your printer is fine. ${LINE} A technician clears the queue next.`, `- ${LINE}`]) assert.ok(passes(s, log), s);
  for (const other of [DIRECTORY, [...DIRECTORY, entry('fleet')], [...DIRECTORY, entry('jamf', false), entry('fleet')], [NONE('directory')], []]) assert.ok(fails(LINE, other), JSON.stringify(other.map((e) => [e.kind, e.ok, e.found])));
  for (const s of ['I checked Jamf, Fleet and the directory.', 'My checks covered Jamf, Fleet and the directory.', 'My checks for you covered Jamf, Fleet and the directory, and your Mac is enrolled in Jamf.', 'My checks for you covered Jamf, Fleet and the directory, and your account is locked.']) assert.ok(fails(s, log), s);
});

// ── Stated values against the record's own values (commercial package 2) ─────────────────────────
const DIR_V = { kind: 'directory', query: 'UA0000001', ok: true, found: true, summary: 'directory read', values: { account: 'rowan@example.com', display: 'Rowan Ash' } };
const held = (kind, query, values) => ({ kind, query, ok: true, found: Boolean(values), summary: `${kind} read`, ...(values ? { values } : {}) });
const JAMF_V = { lastContact: '2026-11-17T09:12:00Z', managed: true };
const FLEET_V = { status: 'online', lastSeen: '2026-11-19T08:30:00Z', enrollment: 'On (automatic)', encryption: true, platform: 'darwin' };
const GOOD_MAC = [DIR_V, held('jamf', 'FAKEMAC0001', JAMF_V), held('fleet', 'FAKEMAC0001', FLEET_V)];
const BAD_MAC = [DIR_V, held('jamf', 'FAKEMAC0001', { ...JAMF_V, managed: false }), held('fleet', 'FAKEMAC0001', { ...FLEET_V, status: 'offline', enrollment: 'Off', encryption: false })];
const EMPTY_MAC = [DIR_V, held('jamf', 'FAKEMAC0001', { lastContact: null, managed: null }), held('fleet', 'FAKEMAC0001', { status: null, lastSeen: null, enrollment: null, encryption: null, platform: null })];
const refusedAs = (re, s, log) => { const p = lookupClaimProblems(s, log); assert.equal(p.length, 1, `${s}\n${JSON.stringify(p)}`); assert.match(p[0], re, s); };
const honest = (s, log) => assert.deepEqual(lookupClaimProblems(s, log), [], s);
const OPPOSITE = /^states the opposite of what the lookup record holds/;
const NO_VALUE = /^states what the lookup record holds no value for/;
const NOT_THEIRS = /^names a device the lookups did not return/;
const GOOD_SAID = [
  'Your Mac is online.', 'Fleet shows your Mac as online.', 'I checked your Mac in Fleet, and it is online.', 'I checked your Mac in Fleet. It is online.',
  'Your laptop is not offline.', "Your Mac isn't offline.", 'FAKEMAC0001 is online in Fleet.', 'Fleet reports an online status for FAKEMAC0001.', "The asker's Mac is online.", "Rowan's Mac is online.",
  'FileVault is on for your Mac.', "Your Mac's disk is encrypted.", 'Disk encryption is enabled on your laptop.', 'Your Mac is not unencrypted.', 'FileVault is on according to Fleet.',
  'Your Mac is managed by IT.', 'Your Mac is not unmanaged.', 'Your Mac is enrolled in MDM.',
];
const BAD_SAID = [
  'Your Mac is offline.', 'Fleet shows your Mac as offline.', 'I checked your Mac in Fleet, and it is offline.', 'Your Mac is no longer online.',
  'Your Mac is offline this morning.', 'Your Mac is offline there.', 'Your Mac is offline all day.', 'Your Mac was offline most of today.',
  'Your MacBook Pro 14 is offline.', 'Your MacBook Air M3 is offline.', 'Your Mac sits offline.', 'Your Mac there is offline.', 'Your Mac is neither online nor enrolled.',
  'FileVault is off on your Mac.', 'FileVault is not enabled on your Mac.', 'Your Mac has no disk encryption.', 'Your Mac is unencrypted.', 'If so your Mac is unencrypted.',
  'Your Mac is unmanaged.', 'After the update your Mac is unmanaged.', 'Your Mac is not enrolled in MDM.',
  'The print queue holds one stuck job. Fleet shows status offline.', 'The print queue holds one stuck job. Fleet shows disk encryption off.',
];

// Catches: the check as it was (any found Fleet read backs "offline" when the read said online), and one that reads the
// state word and not the no-word before it, so "is not offline" is held to offline.
test('values: a true value passes and its opposite is refused, in several phrasings and negations', () => {
  for (const s of GOOD_SAID) { honest(s, GOOD_MAC); refusedAs(OPPOSITE, s, BAD_MAC); }
  for (const s of BAD_SAID) { honest(s, BAD_MAC); refusedAs(OPPOSITE, s, GOOD_MAC); }
  for (const s of ['Your Mac is not enrolled in Jamf.', 'Jamf has no record of your Mac.', 'Your Mac is not in Jamf.', "Your Mac isn't listed in Fleet.", 'Your Mac has never checked in.', 'Your Mac last checked in on 2026-11-02.', 'Your Mac is online and unencrypted.']) refusedAs(OPPOSITE, s, GOOD_MAC);
  for (const s of ['Your Mac last checked in on 2026-11-17.', 'Jamf shows a last contact on November 17.', 'Your Mac is in Jamf.']) honest(s, GOOD_MAC);
  honest('Your Mac is enrolled in Fleet.', BAD_MAC); // the host is in Fleet; the MDM value is another matter
});

// Catches: a missing value read as false ("offline" and "not encrypted" pass on a record that shows neither), and a lock
// state, which no record kept here holds, let through because a device read ran.
test('values: a value missing from the record is refused, whichever way it is stated', () => {
  for (const s of [...GOOD_SAID, ...BAD_SAID]) refusedAs(NO_VALUE, s, EMPTY_MAC);
  refusedAs(NO_VALUE, 'Your Mac last checked in on 2026-11-17.', EMPTY_MAC);
  for (const s of ['Your Mac is locked.', 'I checked your Mac in Jamf, and it is unlocked.', 'Your account is unlocked.']) refusedAs(NO_VALUE, s, GOOD_MAC);
  // saying that it is not shown is honest
  honest('Jamf does not show a last contact.', EMPTY_MAC);
});

// Catches: values of all devices thrown together, so one device's "offline" backs a sentence about the other; and
// "both" or "neither" backed by one device only.
test('values: two devices on one person, each value held to the device it is said of', () => {
  const two = [DIR_V, held('jamf', 'FAKEMAC0001', JAMF_V), held('jamf', 'FAKEWIN0002'), held('fleet', 'FAKEMAC0001', FLEET_V), held('fleet', 'FAKEWIN0002', { ...FLEET_V, status: 'offline', encryption: false, platform: 'windows' })];
  for (const s of ['FAKEMAC0001 is online and FAKEWIN0002 is offline.', 'Your Mac is online and your Windows laptop is offline.', 'One of your two laptops is offline.', 'Fleet reports offline for FAKEWIN0002 and online for FAKEMAC0001.', 'Your Mac is encrypted, but your Windows laptop is not encrypted.']) honest(s, two);
  for (const s of ['FAKEMAC0001 is offline and FAKEWIN0002 is online.', 'FAKEWIN0002 is online.', 'Your Mac is offline.', 'Your Windows laptop is encrypted.', 'Both of your devices are online.', 'FAKEMAC0001 and FAKEWIN0002 are online.', 'Neither of your devices is offline.', 'Fleet reports offline for FAKEMAC0001 and online for FAKEWIN0002.']) refusedAs(OPPOSITE, s, two);
});

// Catches: a found read of the asker's own device backing a claim about another serial, a colleague's laptop, a phone, or
// a Windows laptop when the only device on record is a Mac; and a platform the record holds dropped as unknown.
test('values: a serial, a person or a kind of computer the lookups did not return is refused', () => {
  for (const s of ['Fleet shows FAKEWIN0099 as online.', 'I checked FAKEWIN0099 in Jamf.', 'Your serial number is FAKEWIN0099.', "I checked your manager's laptop in Jamf.", "Quinn's laptop is encrypted.", 'Your Windows laptop is online.',
    'Your iPhone is online.', 'Your iPad is encrypted.', 'Your phone is managed by IT.']) refusedAs(NOT_THEIRS, s, GOOD_MAC);
  refusedAs(NOT_THEIRS, 'Your Mac is online.', [DIR_V, held('jamf', 'FAKELNX0003'), held('fleet', 'FAKELNX0003', { ...FLEET_V, platform: 'ubuntu' })]);
  // a ticket, an update, an error code or a printer model is no serial, and a vendor's page is no one's device
  for (const s of ['Your Mac is online with update KB5034441.', 'Ask IT about ticket INC0012345.', 'I checked your account in the directory and error CAA20003 is a sign-in error.', 'I checked your Mac in Fleet beside the printer HL2270DW.',
    "I also read Apple's Mac setup page.", "I checked Microsoft's device enrollment page and your account in the directory."]) honest(s, GOOD_MAC);
});

// Catches: a check that refuses on the word "offline" wherever it stands: a condition, a hedge, a question, the asker's
// words, a read not made, an instruction, or another thing (a printer, a server) that is offline while the Mac is online;
// and a serial pattern that reads any long word ("connection") as a serial, so "encrypted" there is the Mac's own state.
test('values: honest sentences that hold a state word still pass; a log stored without values keeps the read check only', () => {
  for (const s of [
    'If your Mac is offline, plug it in.', 'Your Mac may be offline.', 'Is your Mac offline?', 'You said your Mac is offline.', 'I could not check whether your Mac is offline.',
    'Please keep your Mac online until IT calls.', 'IT will bring your Mac back online.', 'The queue works again once your Mac is online.', 'This is not because your Mac is offline.',
    'Your Mac is fine; the print server is offline.', 'The printer your Mac uses is offline.', 'The printer on your Mac is offline.', "Your Mac's printer is offline.", 'I checked the printer, and it is offline.', 'Your Mac points at a print server that is offline.',
    'You can use the online portal.', 'Your Mac was last seen online this morning.', 'Your Mac has not checked in since November 17.', 'My checks for you covered Jamf, Fleet and the directory.',
    'Likely cause: the Mac was offline when the profile was sent, not confirmed.', 'Likely cause: the laptop is not enrolled in MDM, not confirmed.',
    'Observed: the asker says the Mac is offline.', "It's unlikely that your Mac is offline.", 'Your laptop is working offline in Outlook.', 'Outlook on your Mac is offline.', 'No other Mac is offline.', "Your Mac isn't unmanaged, unencrypted or offline.",
    'Fleet shows no sign that your Mac is offline.', 'Nothing in Fleet shows your Mac as offline.', 'Fleet shows your Mac as online rather than offline.',
  ]) honest(s, GOOD_MAC);
  for (const s of ['Your Mac uses an encrypted connection to the file server.', 'Your Mac gets a managed profile.']) honest(s, BAD_MAC);
  const old = GOOD_MAC.map(({ values, ...e }) => e);
  for (const s of ['Your Mac is offline.', 'Your Mac is online.']) honest(s, old);
});

// Catches: a wanted state held to the state now. After a fix the record is meant to change, so a read-back or a smallest
// check says the opposite of it, mid-line or on its own line; and labels that swallow the finding after them.
test('values: the state wanted after a fix is not held to the record; a finding beside it still is', () => {
  for (const s of [
    'Fix (a person runs it): restart the agent. Read-back: the agent checks in and Fleet shows the Mac online.', 'Read-back: Fleet shows the Mac online.',
    'Smallest check: restart the agent, and Fleet shows the Mac online if that was it.', 'Fix (a person runs it): run the agent. Scope: one Mac. Rollback: none, the Mac stays managed. Read-back: the Mac is encrypted.',
    '**Done when:** Fleet shows the Mac online.', '## Human-run and read-back\n- A technician restarts the agent; the Mac is online in Fleet.\n\n## Details\nMore for the tech.',
    'Once the agent is restarted, your Mac shows as online.', 'After the technician restarts it, your Mac shows as online in Fleet.', 'After the restart, Fleet shows the Mac online.', 'Fleet shows your Mac as online once the agent restarts.',
    'Fix (a person runs it): enroll the Mac so that it is managed.', 'IT confirms the Mac is online before closing.', 'The technician checks that your Mac is encrypted.', 'Next step: turn FileVault on; Fleet then shows the Mac as encrypted.',
  ]) honest(s, BAD_MAC);
  refusedAs(OPPOSITE, 'Read-back: a test page prints. Observed: Fleet shows the Mac online.', BAD_MAC);
  refusedAs(OPPOSITE, 'Smallest check: read the first job.\nFleet shows the Mac online.', BAD_MAC);
  refusedAs(OPPOSITE, 'When I checked, your Mac was online.', BAD_MAC);
});

// ── Independent review of commercial package 2 ──────────────────────────────────────────────────
const TWO = [DIR_V, held('jamf', 'FAKEMAC0001', JAMF_V), held('jamf', 'FAKEWIN0002'), held('fleet', 'FAKEMAC0001', FLEET_V), held('fleet', 'FAKEWIN0002', { ...FLEET_V, status: 'offline', lastSeen: '2026-11-02T08:30:00Z', encryption: false, platform: 'windows' })];
const NO_JAMF = [DIR_V, held('jamf', 'FAKEWIN0002'), held('fleet', 'FAKEWIN0002', { ...FLEET_V, platform: 'windows' })];

// Catches: a day read only with a full month name or as an ISO date, so any other day counts as right; "last saw" and
// "last online" read as no contact, or the "online" in it as the status now; and a day/month order taken for granted.
test('review claims-2: a wrong last contact is refused in every way of writing the day; the right day passes', () => {
  for (const s of ['Your Mac was last seen on Dec 22.', 'Your Mac was last seen on 22 Dec.', 'Your Mac was last seen on 12/22.', 'Last contact was Dec. 22.', 'Your Mac was last seen on 22 Sept 2026.', 'Your Mac was last seen on 12/22/2026.',
    'Your Mac checked in on December 22.', 'Jamf shows a check-in on Dec 22.', 'Fleet last saw your Mac on December 22.', 'Jamf last heard from your Mac on 12/22.', 'Your Mac was last online on December 22.', 'Your Mac was last seen on the 22nd of December.']) refusedAs(OPPOSITE, s, GOOD_MAC);
  for (const s of ['Your Mac last checked in yesterday, so it is reaching us.', 'Your Mac last checked in this morning.', 'Your Mac last checked in two days ago.', 'Last contact: today.', 'Fleet last saw your Mac an hour ago.', 'Your Mac was last online yesterday.']) refusedAs(NO_VALUE, s, GOOD_MAC);
  for (const s of ['Your Mac was last seen on Nov 19.', 'Your Mac was last seen on 19 Nov.', 'Your Mac was last seen on 11/19.', 'Your Mac was last seen on 19/11.', 'Last contact was Nov. 17.', 'Fleet last saw your Mac on November 19.', 'Your Mac was last seen two days ago, on November 19.',
    'Your Mac was last seen on the 19th of November.', 'Your Mac checked in on November 10.']) honest(s, GOOD_MAC);
  honest('Your Mac was last online on November 19.', BAD_MAC);
  refusedAs(OPPOSITE, 'Fleet last saw your Windows laptop on November 19.', TWO);
});

// Catches: any "to be" before a state taken for a wish, so a report ("seems to be") is never compared; and a lead-in
// before a colon that frees the statement after it, or a colon cut that also frees a label, a condition or a doubt.
test('review claims-3, gates-6: "seems to be" and a lead-in before a colon free no state; a wish, a label and a doubt still do', () => {
  for (const s of ['Your Mac appears to be offline.', 'Your Mac seems to be offline.', 'Your Mac turns out to be offline.', 'Your Mac looks to be unmanaged.', 'Fleet shows your Mac to be offline.', 'Fleet reports the laptop to be unencrypted.', 'Your Mac is known to be offline.',
    'Do not worry: your Mac is unencrypted, so anyone can read it.', 'No need to panic: the disk is unencrypted.', 'I checked Fleet before writing this: your Mac is offline.', 'We can rule out the network: your Mac is offline.', 'After your message I looked again: it is offline and your Mac is unmanaged.', 'I checked your Mac: it is offline.', 'I looked at your Mac before lunch: it is unmanaged.']) refusedAs(OPPOSITE, s, GOOD_MAC);
  for (const s of ['Your Mac needs to be offline for this.', 'Your Mac has to be offline first.', 'We found a way for your Mac to be offline safely.', 'Your Mac is meant to be offline at night.',
    'Likely cause: your Mac is offline.', 'Not confirmed: your Mac is offline.', 'You said: your Mac is offline.', 'The asker writes: the Mac is offline.', 'I could not confirm one thing: your Mac is offline.', 'Please check this first: the Mac is offline.', 'If the light is red: your Mac is offline.', 'Do not worry: your Mac is online.']) honest(s, GOOD_MAC);
});

// Catches: a bare plural dropped as no device, so "both" is compared with nothing; "PC" with no kind, so the Mac's record
// backs it; "PC" read as Windows only, so a Linux PC or a Mac its owner calls a PC is another device; and "all" as a rule.
test('review claims-4: both or all of two devices, and "your PC", are held to their own records', () => {
  for (const s of ['Both laptops are encrypted and online.', 'Both devices are offline.', 'All devices are online.', 'Fleet shows both computers online.', 'All computers are encrypted.', 'The two laptops are online.', 'Your PC is online.', 'Your PC is encrypted.', 'Your PC last checked in on November 19.']) refusedAs(OPPOSITE, s, TWO);
  for (const s of ['Both devices are enrolled in MDM.', 'Your PC is offline.', 'Your PC is not encrypted.', 'One of the two laptops is offline.', 'Fleet shows your two laptops, one offline.', 'Your Mac is online and your PC is offline.', 'All laptops that are online get the update.', 'Laptops are encrypted.']) honest(s, TWO);
  honest('All devices are offline.', GOOD_MAC); // one device on record: a rule or a report on others, as before
  honest('Your PC is online.', [DIR_V, held('jamf', 'FAKELNX0003'), held('fleet', 'FAKELNX0003', { ...FLEET_V, platform: 'ubuntu' })]);
  honest('Your PC is online.', GOOD_MAC);
  refusedAs(OPPOSITE, 'Your PC is offline.', GOOD_MAC);
});

// Catches: a state read only as an adjective, so the plain verb ("Jamf manages your Mac") or having the thing ("has
// FileVault") is compared with nothing; and the verb read whoever manages, or whatever is managed.
test('review claims-6: a state said with the verb, or by having the thing, is compared', () => {
  for (const s of ['Jamf manages your Mac, so the app will arrive on its own.', 'IT manages your Mac.', 'We already manage your laptop.', 'Your Mac has disk encryption, so your files are safe.', 'Your Mac has FileVault, so your files are safe.', 'Your laptop uses FileVault.', 'I checked your Mac in Fleet. It has full disk encryption.']) { refusedAs(OPPOSITE, s, BAD_MAC); refusedAs(NO_VALUE, s, EMPTY_MAC); honest(s, GOOD_MAC); }
  for (const s of ['Jamf does not manage your Mac.', "IT doesn't manage your laptop.", 'Your Mac does not have FileVault.', "Your laptop doesn't use disk encryption."]) { refusedAs(OPPOSITE, s, GOOD_MAC); honest(s, BAD_MAC); }
  for (const s of ['You manage your Mac in System Settings.', 'The guide shows how to manage your Mac.', 'IT manages the printer.', 'We manage the laptops with Jamf.', 'Jamf manages your account.', 'Your Mac has FileVault turned off.', 'Windows uses BitLocker.', 'Macs use FileVault.', 'Your Mac may have FileVault.', 'Your Mac has a FileVault recovery key.']) honest(s, BAD_MAC);
});

// Catches: a label line with no device or product in it held to nothing, and "Managed: no" read as managed.
test('review claims-7: a label line of a note is of the asker\'s device; "managed: no" is a value', () => {
  assert.equal(lookupClaimProblems('Observed:\n- Status: offline\n- Last seen: 2026-12-22\n- Disk encryption: off\n- Managed: no', GOOD_MAC).length, 4);
  for (const s of ['Observed: status offline.', 'Observed: Jamf managed: no.', '- Status: offline', '- Online: no', '- Encrypted: no', '- Enrolled: false', '- Last contact: 2026-12-22', '- Last check-in: Dec 22']) refusedAs(OPPOSITE, s, GOOD_MAC);
  assert.deepEqual(lookupClaimProblems('Observed:\n- Status: online\n- Last seen: 2026-11-19\n- Disk encryption: on\n- Managed: yes', GOOD_MAC), []);
  for (const s of ['Observed: status online; last seen 2026-11-19.', '- Managed: yes', '- Encrypted: yes', '- Status: open', 'The printer is offline. Status: offline.', 'Managed devices get updates at night.', 'Last seen on your screen: an error.', '- Printer: second floor\n- Status: offline', 'Printer status: offline.']) honest(s, GOOD_MAC);
  honest('- Managed: no', BAD_MAC);
});

// Catches: a name before the verb that is no mention, so an app's state is put on the Mac named just before it.
test('review claims-8: a state said of an app is the app\'s, not the device\'s named before it', () => {
  for (const s of ['Your Mac is online, but Outlook is offline.', 'Your Mac is online, but Teams is offline.', 'Your Mac is online and OneDrive shows as offline.', 'Your Mac is encrypted, but Dropbox is not encrypted.', 'Your Mac is online. Outlook is offline, which is why new mail is not arriving.', 'Your Mac is online, but Google Drive is still offline.', 'Your Mac is online while Zoom appears offline.']) honest(s, GOOD_MAC);
  for (const s of ['Your Mac is managed, but it is offline.', 'I checked your Mac. That is offline.', 'I checked your Mac. Everything is offline.', 'Your Mac is managed and still is offline.', 'Fleet shows the MacBook Air is offline.', 'Outlook is fine, but the Mac is offline.', 'I checked your Mac. FileVault is off.']) refusedAs(OPPOSITE, s, GOOD_MAC);
  // a plain noun that opens a sentence is no app's name
  for (const s of ['I checked your Mac. Storage is encrypted.', 'I checked your Mac. Data is encrypted.', 'I checked your Mac. Files are encrypted.']) refusedAs(OPPOSITE, s, BAD_MAC);
});

// Catches: any phrase ending in a device word taken for the asker's recorded device, so a true "not enrolled" of a loaner
// is called the opposite of the Mac's record; and one freed whole, so a good state no record holds passes.
test('review claims-9: another device\'s missing state is not the opposite of this one\'s record; its good state has no value held', () => {
  for (const s of ['The loaner laptop is not enrolled.', 'Your new laptop is not in Jamf yet, so a technician will enroll it.', 'Your personal laptop is not enrolled.', 'Your home computer is not managed.', 'The front desk computer is offline.', 'The other Mac is offline.', 'The meeting room PC is offline.', 'Your personal phone is not enrolled.', 'The spare laptop is unmanaged.']) honest(s, GOOD_MAC);
  for (const s of ['The loaner laptop is online.', 'Your home computer is encrypted.', 'The other Mac is managed.']) refusedAs(NO_VALUE, s, BAD_MAC);
  for (const s of ['Your work laptop is offline.', 'Your company Mac is not managed.', "Your Mac's disk is not encrypted.", 'Your new laptop, FAKEMAC0001, is offline.']) refusedAs(OPPOSITE, s, GOOD_MAC);
  honest('Your new laptop is online and enrolled.', GOOD_MAC);
});

// Catches: "no record" held to a found read, so a note cannot say what an empty read shows; one that lets any clause
// through once a read found nothing, or on a read that failed; and a reason that says the read did not run.
test('review claims-10: a read that found nothing backs a clause that only says there is no record', () => {
  for (const s of ['Jamf has no computer record for FAKEWIN0002.', 'Jamf has no record of your PC.', 'Your PC is not in Jamf, which is only for Apple devices.', 'Jamf holds no entry for your laptop.', "Your laptop isn't in Jamf.",
    'Observed: the directory lists one device. Jamf has no computer record for FAKEWIN0002. Fleet shows it online, last seen 2026-11-19, disk encryption on.']) honest(s, NO_JAMF);
  for (const s of ['Jamf shows your laptop.', 'Your laptop is in Jamf.', 'Jamf has no record of your laptop and shows it as managed.', 'Jamf has no problem with your laptop.', 'Jamf has no record of your old laptop, and this one is enrolled in Jamf.']) assert.ok(fails(s, NO_JAMF), s);
  assert.match(lookupClaimProblems('Jamf shows your laptop.', NO_JAMF)[0], /states a jamf read, and that read found nothing/);
  assert.ok(fails('Jamf has no record of your laptop.', [DIR_V, entry('jamf', false)]), 'a read that failed says nothing');
  assert.ok(fails('Jamf has no record of your laptop.', DIRECTORY), 'no read');
  refusedAs(OPPOSITE, 'Jamf has no record of your Mac.', GOOD_MAC);
});

// Catches: "no" read as covering two words at most, so "no directory or device lookup" is a directory read; and one that
// covers a lookup said to have run after another "no".
test('review GO-8: "no" before two joined kinds of lookup covers both', () => {
  for (const s of ['No directory or device lookup is set up for this customer, so nothing was looked up.', 'No directory or device lookup was run, as none is set up.', 'No Jamf or directory lookup was run.', 'No printer, device or account lookup was run.', 'No device lookups or directory reads were run.', 'No directory lookup was run.']) assert.ok(passes(s, []), `${s}: ${lookupClaimProblems(s, []).join(' | ')}`);
  for (const s of ['No problem, the directory lookup was run.', 'The directory lookup was run.', 'No printer was found and the directory shows your account.']) assert.ok(fails(s, []), s);
});

// Found by the last read of package 2. Wrong implementations it catches: any capitalised word before the verb taken for an
// app, so a wrong state of the asker's own computer passes under its drive's or its model's name; and a label line of a
// scanner or a print queue not known as another thing, so its "Status: offline" is held to the asker's Mac.
test('only a known app\'s name frees a state; a label line of another thing is that thing\'s', () => {
  for (const s of ['I checked your Mac in Fleet. Startup Disk is encrypted, so your files are safe.', 'I checked your Mac. SSD is encrypted.', 'I checked your Mac. Macintosh HD is encrypted.', 'I checked your Mac. Connection is online.', 'I checked your Mac. ThinkPad Edge is online.']) refusedAs(OPPOSITE, s, BAD_MAC);
  honest('Your Mac is online, but Outlook is offline.', GOOD_MAC);
  for (const s of ['- Print queue: FLOOR2\n- Status: offline', '- Scanner: front desk\n- Status: offline', '- Office printer: floor 3\n- Status: offline']) honest(s, GOOD_MAC);
  refusedAs(OPPOSITE, '- Status: offline', GOOD_MAC);
});
