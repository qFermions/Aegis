'use strict';
// containment-order.test.js: on an account someone else may be using, the way in is closed before the sessions
// are ended (batch 16, task 22, fix round 2).
//
// EXPECTED DECISION (written before the knowledge and the runbooks were turned round)
// - Whoever holds the password signs straight back in after a session end. So the credential is reset (or the
//   sign-in is blocked, disabled or suspended) first, and the sessions and tokens are ended straight after.
//   Vendor pages: knowledge/security/sources.md, "Read on 2026-12-19".
// - Steps: in tree 4, in the method, in the identity table of the safe changes and in every runbook about a
//   compromise, the first step that closes the way in comes before the first step that ends sessions. A step is a
//   heading, a numbered or bulleted line or a table row. The gate ids the steps name are compared on their own.
// - Sentences: no sentence of the security knowledge or of a runbook puts the session end before the reset.
// - One wrong implementation this catches: the tree and the phase titles are turned round, but the table under
//   "Close the way in" still names the session gates. The words read right and the tech clicks in the old order.
// shortcut: it reads words, so a step in words it does not know ("kick them out") is not seen; add the words here.
// Run: node --test scripts/containment-order.test.js

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const ROOT = path.resolve(__dirname, '..');
const read = (file) => fs.readFileSync(path.join(ROOT, file), 'utf8');
const mdIn = (dir) => fs.readdirSync(path.join(ROOT, dir)).filter((f) => f.endsWith('.md')).sort().map((f) => `${dir}/${f}`);
const KNOWLEDGE = mdIn('knowledge/security');
const RUNBOOKS = mdIn('.claude/commands');
// a runbook that contains a compromise says so in its description; okta-mfa-reset names one only to send it elsewhere,
// and its own session clear is the step for a sign-in loop
const COMPROMISE = RUNBOOKS.filter((f) => /^description:.*(?:compromis|security alert)/im.test(read(f)) && !f.endsWith('/okta-mfa-reset.md'));

const WORDS = {
  ends: /\b(?:end|clear|revok|invalidat|kill)\w*\b[^.;:|]{0,45}\b(?:sessions?|refresh tokens)\b|\bsessions? (?:end|clear|revocation)\b/i,
  closes: /\breset\w*\b[^.;:|]{0,30}\b(?:passwords?|credentials?)\b|\bpassword reset\b|\b(?:block|suspend|disabl)\w*\b[^.;:|]{0,30}\b(?:accounts?|sign-ins?)\b/i,
};
const GATES = {
  ends: /\b[a-z0-9-]*(?:session-revoke|clear-sessions|revoke-sessions|reset-cookies)(?:-portal)?\b/,
  closes: /\b(?:password-reset-(?:cloud|synced)-portal|[a-z0-9-]*(?:reset-password|reset-password-portal|containment-password-portal|account-block|ad-disable|suspend-portal))\b/,
};
// the same order as a bare list: "capture, sessions, password"
const LIST = /\bsessions?(?: and tokens)?,? (?:then |and )?(?:the )?(?:password|credential)\b/i;
// a gate's fields other than its effect: its words belong to the gate and are no order of steps
const FIELD = /^- \*\*(?:Target|Scope|Reversibility|Required confirmation|Failure behavior|Read-back):\*\*/;
const at = (re, text) => { const m = re.exec(text); return m ? m.index : -1; };

// The steps of a text in reading order. A preview authorizes nothing, and a fenced block is the twin of a step.
function stepsOf(text) {
  let fenced = false;
  return text.split('\n').map((line, i) => ({ line: i + 1, text: line })).filter(({ text: l }) => {
    if (/^\s*```/.test(l)) { fenced = !fenced; return false; }
    if (fenced || /PREVIEW ONLY/.test(l) || FIELD.test(l)) return false;
    return /^(?:#{2,6} |\s*(?:\d+[.)]|[-*]) |\| |<!-- SAFETY GATE |\*\*\d+\. )/.test(l);
  });
}

// '' when the order holds, 'not both' when the text does not give both steps, else the step that comes too early.
function tooEarly(text, kind) {
  const steps = stepsOf(text);
  const ends = steps.find((s) => at(kind.ends, s.text) >= 0);
  const closes = steps.find((s) => at(kind.closes, s.text) >= 0);
  if (!ends || !closes) return 'not both';
  if (closes.line < ends.line || (closes.line === ends.line && at(kind.closes, ends.text) < at(kind.ends, ends.text))) return '';
  return `line ${ends.line} ends the sessions before line ${closes.line} closes the way in: ${ends.text.trim().slice(0, 120)}`;
}

// The sentences that put the session end before the reset. The known limit of the session read-back names a
// revocation and a reset as two things that move one time stamp; it is no order of steps.
function turned(text) {
  return text.split('\n').flatMap((l, i) => (FIELD.test(l) ? [] : l.split(/(?<=[.;:!?])\s+|\s\|\s/))
    .filter((s) => (LIST.test(s) || (at(WORDS.ends, s) >= 0 && at(WORDS.closes, s) > at(WORDS.ends, s))) && !/signInSessionsValidFromDateTime/.test(s))
    .map((s) => `line ${i + 1}: ${s.trim().slice(0, 140)}`));
}

function section(file, heading) {
  const part = read(file).split(/^(?=## )/m).find((s) => s.startsWith(heading));
  assert.ok(part, `${file} has no section "${heading}"`);
  return part;
}

test('tree 4, the method and the safe changes close the way in before they end the sessions', () => {
  const tree = section('knowledge/security/decision-trees.md', '## 4. The identity revocation order');
  assert.equal(tooEarly(tree, WORDS), '', 'tree 4');
  assert.equal(tooEarly(read('knowledge/security/method.md'), WORDS), '', 'method.md');
  const changes = section('knowledge/security/safe-changes.md', '## Identity');
  assert.equal(tooEarly(changes, WORDS), '', 'safe-changes.md, the words');
  assert.equal(tooEarly(changes, GATES), '', 'safe-changes.md, the gates');
});

test('every runbook about a compromise closes the way in before it ends the sessions, in its words and in its gates', () => {
  for (const name of ['identity-compromise', 'security-alert-triage', 'incident-triage', 'phishing-bec', 'gws-account-containment']) {
    assert.ok(COMPROMISE.includes(`.claude/commands/${name}.md`), `${name} is read as a runbook about a compromise`);
  }
  const bad = COMPROMISE.flatMap((f) => [['words', WORDS], ['gates', GATES]]
    .map(([what, kind]) => ({ f, what, why: tooEarly(read(f), kind) }))).filter((x) => x.why && x.why !== 'not both')
    .map((x) => `${x.f} (${x.what}): ${x.why}`);
  assert.deepEqual(bad, []);
  // the two that hold the session gates must give both steps, or the comparison above says nothing about them
  for (const name of ['identity-compromise', 'security-alert-triage']) {
    assert.equal(tooEarly(read(`.claude/commands/${name}.md`), GATES), '', `${name} names both gates`);
  }
});

test('no sentence of the security knowledge or of a runbook puts the session end before the reset', () => {
  assert.deepEqual([...KNOWLEDGE, ...RUNBOOKS].flatMap((f) => turned(read(f)).map((l) => `${f} ${l}`)), []);
});

// ── The incident playbooks (breaker round 7, CO1 to CO4) ──
// modules/security/incident_response.md can run one containment step on an account itself, the session end; what closes the
// way in is a "Prepare" step that routes to another runbook. So the session step has to say what it waits for.
const IR = 'modules/security/incident_response.md';
const PLAYBOOKS = read(IR).split(/^(?=## )/m).filter((s) => s.startsWith('## IR-')).map((text) => ({ id: text.slice(3, 8), title: text.split('\n')[0], text, steps: text.split('\n') }));
const sessionSteps = (p) => p.steps.filter((l) => /^\d+\. \*\*Request Entra session revocation\*\*/.test(l));
const WAITS = /\bonly after (?:the|a) [^.;]*\b(?:block|reset)\b[^.;]*\bread back\b/i;

// Wrong implementation it catches: the steps stand in the right order, but the session step still runs while the block
// is only prepared.
test('a playbook for an account someone else may hold ends the sessions only after the block or the reset was read back', () => {
  const ends = PLAYBOOKS.filter((p) => sessionSteps(p).length);
  assert.deepEqual(ends.map((p) => p.id), ['IR-01', 'IR-03', 'IR-04', 'IR-05'], 'the playbooks that end sessions');
  // a lost device is the one exception: nobody else holds the password, so the session end closes nothing too early
  assert.match(ends[1].title, /Lost or Stolen Device/);
  const bad = ends.filter((p) => p.id !== 'IR-03').flatMap((p) => sessionSteps(p).filter((l) => !WAITS.test(l)).map((l) => `${p.id}: ${l.slice(0, 160)}`));
  assert.deepEqual(bad, []);
  assert.doesNotMatch('3. **Request Entra session revocation** once the block is prepared.', WAITS, 'a block that is only prepared is not waited for');
});

// Wrong implementation it catches: a playbook that only waits, so a slow directory sync leaves the attacker's sessions open.
// /identity-compromise Phase B says what to do then: end them now, and again after the read-back.
const SLOW_SYNC = /\bsynced account\b[^.]*\bmore than a few minutes\b[^.]*\bnow, and again after the read-back\b/i;
test('a playbook does not leave the sessions open while a synced account waits for its sync', () => {
  const steps = PLAYBOOKS.filter((p) => p.id !== 'IR-03').flatMap((p) => sessionSteps(p).map((l) => [p.id, l]));
  assert.equal(steps.length, 3);
  assert.deepEqual(steps.filter(([, l]) => !SLOW_SYNC.test(l)).map(([id]) => id), []);
});

// Wrong implementation it catches: IR-03 sends the reader to IR-01's session gate, whose step now waits for a block or a
// reset, and says nothing of it, so a lost device's sessions stay open for a wait that is not theirs.
test('a lost device\'s sessions end at once, and a password that may be in other hands goes to IR-01', () => {
  const steps = sessionSteps(PLAYBOOKS.find((p) => p.id === 'IR-03'));
  assert.equal(steps.length, 2);
  for (const l of steps) assert.match(l, /\bat once\b[^.]*\bwait\b[^.]*\bpassword may be in other hands\. If that may be so here, work IR-01\b/i);
});

// Wrong implementation it catches: the reset moved up in the list while the session gate still stands above it.
test('IR-01 puts the password reset before the session end and before its gate', () => {
  const { steps } = PLAYBOOKS.find((p) => p.id === 'IR-01');
  const [reset, gate, ends] = [/^\d+\. \*\*Prepare the authoritative password reset\*\*/, /^<!-- SAFETY GATE \[ir-session-revoke\] -->$/, /^\d+\. \*\*Request Entra session revocation\*\*/].map((re) => steps.findIndex((l) => re.test(l)));
  assert.ok(reset > 0 && gate > 0 && ends > 0, `reset ${reset}, gate ${gate}, session end ${ends}`);
  assert.ok(reset < gate && gate < ends, `the reset is line ${reset + 1} of IR-01, the session gate line ${gate + 1}, the session end line ${ends + 1}`);
});

// ── No step waits for a later one (the fresh review of 2026-12-19, finding 3) ──
// Wrong implementations it catches: the Okta session clear, which needs an Active user, held before the hand-over that makes
// the user Active, so the person stays out and Phase D never starts; a blocked account opened after its person was asked to
// sign in and register; and a new password that IR-01 gives to nobody and no later step hands over.
test('in a takeover no step waits for a later one, and the new password reaches the person', () => {
  const phases = read('.claude/commands/identity-compromise.md').split(/^(?=## Phase )/m);
  const phase = (l) => phases.find((p) => p.startsWith(`## Phase ${l}`)).split('\n');
  const okta = phase('C').find((l) => l.startsWith('| Okta |'));
  assert.match(okta, /Active only once the person has signed in with the new password/);
  assert.match(okta, /nothing waits for it\b[^|]*\bgo on with Phase D and the hand-over\b[^|]*\brun the clear right after that first sign-in\b/);
  const steps = phase('E').filter((l) => /^\d+\. /.test(l));
  const [opens, registers] = [/\bopened again\b/, /\bregisters a new method\b/].map((re) => steps.findIndex((l) => re.test(l)));
  assert.ok(opens >= 0 && opens < registers, `opened again: step ${opens + 1}, registers: step ${registers + 1}`);
  const recover = PLAYBOOKS.find((p) => p.id === 'IR-01').text.split(/^### /m).find((s) => s.startsWith('Recover'));
  assert.match(recover, /^\d+\. \*\*Hand the new password over\b[^\n]*\bprove it is the person\b[^\n]*\bnever by email or chat\b/m);
});

// Wrong implementation it catches: a blocked account opened again with the password the attacker holds, because the block was
// chosen instead of the reset and nothing asks for the reset before the opening (the reviewer's second look, New A).
test('an account is opened again only with a password nobody else holds', () => {
  const opens = read('.claude/commands/identity-compromise.md').split('\n').find((l) => /^\d+\. A blocked or suspended account is opened again\b/.test(l));
  assert.match(opens, /\bonly once its password has been reset to one nobody else holds and read back\b/);
  assert.match(opens, /\bOkta\b[^.]*\bthe reset with \*\*Sign out user\*\* ticked is the very next step\b/);
  assert.match(opens, /\bEnd the account's sessions again straight after\b/);
  const unblock = PLAYBOOKS.find((p) => p.id === 'IR-01').steps.find((l) => /^\d+\. \*\*Unblock sign-in\*\*/.test(l));
  assert.match(unblock, /\bonly once the password has been reset \(step 2\) and read back\b/);
});

// ── A line about an attacker (breaker round 7, CO5 and CO11) ──
// A line that names an attacker, a takeover or a triage step and ends the sessions says first how the way in is closed.
// A cookie reset closes nothing; a line about the Okta Verify sign-in loop is about a stuck app, not an attacker.
const WHO = /\battackers?\b|\btakeover\b|\btriage step\b|\bcompromised?\b|\bsomeone else\b/i;
const SIGNS_OUT = new RegExp(`${WORDS.ends.source}|\\bsign the user out\\b`, 'i');
const SHUTS = /\breset\w*\b[^.;:|]{0,30}\b(?:passwords?|credentials?)\b|\bpassword reset\b|\b(?:suspend|block|disabl|contain)\w*\b|\bclose the way in\b|\bthe way in is closed\b/i;
const unshut = (text) => text.split('\n').map((l, i) => ({ line: i + 1, text: l }))
  .filter(({ text: l }) => !FIELD.test(l) && WHO.test(l) && !/sign-in loop|Okta Verify loop/.test(l) && at(SIGNS_OUT, l) >= 0 && !(at(SHUTS, l) >= 0 && at(SHUTS, l) < at(SIGNS_OUT, l)))
  .map((l) => `line ${l.line}: ${l.text.trim().slice(0, 160)}`);

// Wrong implementation it catches: "reset the cookies, then end the Okta session" for an attacker who still holds the
// Okta password; the words "reset" and "then" are there and the way in is open.
test('a line about an attacker or a triage step says how the way in is closed before it ends a session', () => {
  const files = [...KNOWLEDGE, ...RUNBOOKS, ...mdIn('modules/security')];
  assert.deepEqual(files.flatMap((f) => unshut(read(f)).map((l) => `${f} ${l}`)), []);
  assert.equal(unshut('- An attacker may hold it: reset the cookies, then end the Okta session.').length, 1);
  assert.equal(unshut('- An attacker may hold it: reset the Okta password, then end the Okta session.').length, 0);
  assert.equal(unshut('**Purpose:** sign the user out everywhere, or as a triage step.').length, 1);
});

// ── The identity check in a takeover (breaker round 7, CO6 and CO7) ──
// The Okta and Google reset gates wait for an identity check, because they hand a new password to whoever asked. That
// stays, word for word. In a takeover worked from /identity-compromise the new password goes to nobody, so there, and
// nowhere else, the check comes before the hand-over instead of before the reset. One pinned sentence outside the gate
// says so in each reset runbook; any other sentence that lifts the check is a failure.
const ONE_CASE = '**One case only: a takeover worked from `/identity-compromise` Phase B.** There the new password goes to nobody and stays in the password manager, security has been told and the ticket says so, and the identity check comes before the hand-over, not before the reset. Every other reset, however urgent, waits for the identity check.';
const RESETS = [
  { file: '.claude/commands/okta-user-lifecycle.md', gate: 'okta-user-lifecycle-reset-password-portal', waits: '**PORTAL ACTION [okta-user-lifecycle-reset-password-portal]:** Only after identity is verified out of band and the exact match:', also: [] },
  { file: '.claude/commands/gws-password-reset.md', gate: 'gws-password-reset-password-portal', waits: '**PORTAL ACTION [gws-password-reset-password-portal]:** Only after Phase A and the exact match:', also: ['- Verify the requester before Phase B:', '- Verify the requester through the agreed channel;', '[ ] requester verified'] },
];
const CHECK = /\bidentity (?:check|proof|is)\b|\brequester\b|\bwaits? for the person\b|\bwho (?:is asking|asked)\b/i;
const LIFTS = /\b(?:does|do|need|needs|must) not (?:wait|need|apply)\b|\bneed not\b|\bno need\b|\bnot needed\b|\bwithout\b|\bskip\w*\b|\bwaive\w*\b|\bexcept\w*\b|\bunless\b|\bnot before\b|\bafter the reset\b|\bbefore the hand-over\b/i;
// the one sentence there today that names a reset without the check, as a warning
const WARNING = 'A reset without an identity check hands the account to whoever asked.';
const frees = (text) => text.split('\n').flatMap((l, i) => l.split(/(?<=[.;!?](?:\*\*)?)\s+/).filter((s) => s !== WARNING && CHECK.test(s) && LIFTS.test(s)).map((s) => `line ${i + 1} lifts the identity check: ${s.slice(0, 140)}`));

function looseReset(text, { gate, waits, also }) {
  const lines = text.split('\n');
  const mark = lines.indexOf(`<!-- SAFETY GATE [${gate}] -->`);
  const start = lines.slice(0, mark).findLastIndex((l) => l.startsWith('## Phase B'));
  const said = lines.flatMap((l, i) => (l === ONE_CASE ? [i] : []));
  return [
    ...(lines.includes(waits) ? [] : ['the gate no longer waits for the identity check']),
    ...also.filter((w) => !text.includes(w)).map((w) => `gone: ${w}`),
    ...(said.length === 1 && said[0] > start && said[0] < mark ? [] : ['the one case is missing, reworded or not in Phase B before the gate']),
    ...frees(lines.filter((l) => l !== ONE_CASE).join('\n')),
  ];
}

// Wrong implementation it catches: the exception is written for "a suspected compromise" or "an urgent reset", so an
// ordinary reset asked for by the attacker goes through with no identity check.
test('a takeover moves the identity check to the hand-over, and no ordinary reset is freed from it', () => {
  assert.deepEqual(RESETS.flatMap((r) => looseReset(read(r.file), r).map((p) => `${r.file}: ${p}`)), []);
  for (const r of RESETS) {
    const good = [...(r.also.map((w) => w)), '## Phase B', ONE_CASE, `<!-- SAFETY GATE [${r.gate}] -->`, r.waits].join('\n');
    assert.deepEqual(looseReset(good, r), [], 'the reader passes the pinned sentence');
    for (const [what, bad] of [
      ['widened by a manager', good.replace('Phase B.**', 'Phase B, or a reset the manager vouches for.**')],
      ['widened to any suspicion', good.replace('a takeover worked from `/identity-compromise` Phase B', 'a suspected compromise')],
      ['the last sentence dropped', good.replace(' Every other reset, however urgent, waits for the identity check.', '')],
      ['a second exception', `${good}\nAn urgent reset does not wait for the identity check.`],
      ['the check skipped for a known voice', `${good}\nSkip the identity check when the tech knows the person.`],
      ['the gate itself reworded', good.replace('Only after', 'After')],
      ['said after the gate only', good.replace(`${ONE_CASE}\n`, '') + `\n${ONE_CASE}`],
    ]) assert.notDeepEqual(looseReset(bad, r), [], `${r.gate}: ${what}`);
  }
});

// Wrong implementation it catches: the takeover runbook only says "do not wait for the person", with no word on who
// holds the password, who was told and when the check is done.
test('the takeover runbook says what holds in place of the identity check, and that the check is still done', () => {
  const b = section('.claude/commands/identity-compromise.md', '## Phase B: Close the way in').split('\n');
  const here = b.filter((l) => l.startsWith('**The identity check, in a takeover worked from this runbook only.**'));
  assert.equal(here.length, 1, 'one paragraph in Phase B says it');
  for (const [what, re] of [
    ['why the gates wait', /wait for an identity check, because an ordinary reset hands a new password to whoever asked/],
    ['the password goes to nobody', /the new password goes to nobody and stays in the password manager, so the reset does not wait for the person/],
    ['security was told and the ticket says so', /security has been told, and the ticket says who was told and when/],
    ['the check is done before the hand-over', /the identity check is done before the hand-over, after Phase C/],
    ['nothing is sent by email', /never an emailed link or password/],
    ['it fails closed', /If any of these does not hold, the gate waits for the identity check, as it says\./],
  ]) assert.match(here[0], re, what);
  assert.deepEqual(frees(read('.claude/commands/identity-compromise.md').split('\n').filter((l) => l !== here[0]).join('\n')), []);
});

test('the reader catches a half-turned runbook, and takes a block or a suspend as closing the way in', () => {
  const half = ['## Phase B: Close the way in: reset the credential', '| Entra | `security-session-revoke-portal` |', '## Phase C: End the sessions', '| Entra | `password-reset-cloud-portal` |'].join('\n');
  assert.equal(tooEarly(half, WORDS), '', 'the titles alone read right');
  assert.match(tooEarly(half, GATES), /^line 2 ends the sessions before line 4/);
  assert.match(tooEarly('1. End the sessions and tokens.\n2. Reset the password.', WORDS), /^line 1 /);
  assert.equal(tooEarly('1. Block the sign-in.\n2. Revoke the sessions.\n3. Reset the password.', WORDS), '');
  assert.equal(tooEarly('| suspend | `gws-account-containment-suspend-portal` |\n| cookies | `gws-password-reset-cookies-portal` |', GATES), '');
  assert.equal(turned('Contain it (end sessions, then reset the password).').length, 1);
  assert.equal(turned('Contain it (capture, sessions, password, then its rules).').length, 1);
  assert.equal(turned('Contain it (reset the password, then end sessions).').length, 0);
});
