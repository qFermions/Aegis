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
