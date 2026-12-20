'use strict';
require('../../../scripts/adapters/socket-tripwire.js');
// charter.test.js: the auto-post switch's charter (batch 15, apps/slack/DESIGN.md). Posting without a person's approval
// is allowed only when config/charter.json says the owner allowed it, with who decided and when.
// Run: node --test apps/slack/src/charter.test.js

const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');

const { autoPostAllowed, requireAutoPostAllowed, AutoPostRefused } = require('./charter.js');
const { REPO_ROOT } = require('../../../scripts/eval/judged/paths.js');
const { postDraft } = require('./post.js');
const { fakePoster } = require('./fakes.js');

const made = [];
test.after(() => { for (const d of made) fs.rmSync(d, { recursive: true, force: true }); });
// A temporary repository root holding config/charter.json with the given text (a string, or an object written as JSON);
// undefined writes none.
function root(charter) {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'aegis-slack-charter-'));
  made.push(d);
  fs.mkdirSync(path.join(d, 'config'));
  if (charter !== undefined) fs.writeFileSync(path.join(d, 'config', 'charter.json'), typeof charter === 'string' ? charter : JSON.stringify(charter));
  return d;
}
const entry = (fields) => ({ slack_auto_post: { owner_allowed: false, decided_by: null, decided_on: null, note: 'test', ...fields } });
// batch 16, task 26: an allowing charter names one workspace, and a team is asked about
const TEAM = 'T0AAAA1';
const OTHER = 'T0BBBB2';
const decided = { owner_allowed: true, decided_by: '[ADMIN_NAME]', decided_on: '2026-11-20' };

// Wrong implementation it catches: a committed charter that allows auto-posting, or a reader that treats the committed
// open decision as allowed.
test('the committed charter is an open owner decision: auto-posting is refused', () => {
  const committed = JSON.parse(fs.readFileSync(path.join(REPO_ROOT, 'config', 'charter.json'), 'utf8')).slack_auto_post;
  assert.equal(committed.owner_allowed, false);
  assert.equal(committed.decided_by, null);
  assert.equal(committed.decided_on, null);
  assert.match(committed.note, /open owner decision/i);
  const result = autoPostAllowed(REPO_ROOT);
  assert.equal(result.allowed, false);
  assert.throws(() => requireAutoPostAllowed(REPO_ROOT), AutoPostRefused);
});

// Wrong implementation it catches: a reader that allows on a missing or broken file (fails open), on owner_allowed read
// as truthy ("true", 1), or on owner_allowed true with who or when left empty.
test('refused: the charter missing, unreadable, not JSON, false, truthy but not true, or true without who and when', () => {
  const cases = {
    missing: root(undefined),
    'not JSON': root('{ owner_allowed: true'),
    'no entry': root({}),
    false: root(entry({ owner_allowed: false, decided_by: 'owner', decided_on: '2026-11-20' })),
    'the string true': root(entry({ owner_allowed: 'true', decided_by: 'owner', decided_on: '2026-11-20' })),
    'the number 1': root(entry({ owner_allowed: 1, decided_by: 'owner', decided_on: '2026-11-20' })),
    'true, no who': root(entry({ owner_allowed: true, decided_by: null, decided_on: '2026-11-20' })),
    'true, no when': root(entry({ owner_allowed: true, decided_by: 'owner', decided_on: '' })),
    'true, blank who': root(entry({ owner_allowed: true, decided_by: '   ', decided_on: '2026-11-20' })),
  };
  // unreadable: a folder where the file should be
  const unreadable = root(undefined);
  fs.mkdirSync(path.join(unreadable, 'config', 'charter.json'));
  cases.unreadable = unreadable;
  for (const [name, dir] of Object.entries(cases)) {
    const result = autoPostAllowed(dir);
    assert.equal(result.allowed, false, name);
    assert.ok(result.reason.length > 0, `${name}: a reason is given`);
    assert.throws(() => requireAutoPostAllowed(dir), (e) => e instanceof AutoPostRefused && e.message.includes(result.reason), name);
  }
});

// Breaker N1. Wrong implementation it catches: decided_on checked only for being filled, so "yesterday" or a date that
// does not exist turns the switch on; or a check by pattern alone, which takes 2026-02-30 and 2026-13-01.
test('refused: decided_on that is not a calendar date written YYYY-MM-DD', () => {
  for (const when of ['yesterday', '20 November 2026', '2026-11-20T10:00:00Z', '2026-13-01', '2026-02-30', '2026-11-2']) {
    const result = autoPostAllowed(root(entry({ owner_allowed: true, decided_by: '[ADMIN_NAME]', decided_on: when })));
    assert.equal(result.allowed, false, when);
    assert.match(result.reason, /decided_on/, when);
  }
  assert.equal(autoPostAllowed(root(entry({ owner_allowed: true, workspace: TEAM, decided_by: '[ADMIN_NAME]', decided_on: '2024-02-29' })), TEAM).allowed, true, 'a leap day is a date');
});

// Wrong implementation it catches: a reader that never allows (the switch could never be turned on by the owner).
test('allowed: owner_allowed exactly true with decided_by and decided_on filled', () => {
  const dir = root(entry({ owner_allowed: true, workspace: TEAM, decided_by: '[ADMIN_NAME]', decided_on: '2026-11-20' }));
  assert.deepEqual(autoPostAllowed(dir, TEAM), { allowed: true, reason: 'the owner allowed auto-posting (person "[ADMIN_NAME]", 2026-11-20)' });
  assert.doesNotThrow(() => requireAutoPostAllowed(dir, TEAM));
});

// Batch 16, task 26. Wrong implementation it catches: workspace read as optional, so a charter without it allows every
// team in the config (the batch 15 reader); or a team check written entry.workspace !== teamId alone, which lets an absent
// workspace through when the team asked about is absent too (undefined === undefined).
test('refused: owner_allowed true and decided, but no workspace field, whatever team is asked about', () => {
  const dir = root(entry(decided));
  for (const teamId of [TEAM, OTHER, undefined, null, '']) {
    const result = autoPostAllowed(dir, teamId);
    assert.equal(result.allowed, false, String(teamId));
    assert.match(result.reason, /workspace/, String(teamId));
    assert.throws(() => requireAutoPostAllowed(dir, teamId), (e) => e instanceof AutoPostRefused && e.message.includes(result.reason), String(teamId));
  }
});

// Batch 16, task 26. Wrong implementation it catches: workspace checked only for being filled, so a wildcard, a list, two
// ids in one string, or a lower-case or padded id passes and the scope is not one named workspace; each is asked about
// with the field's own value too, so a bare equality with no shape check is caught.
test('refused: a workspace that is not one Slack team id', () => {
  for (const workspace of [null, '', '   ', '*', 'all', 't0aaaa1', ' T0AAAA1', 'T0AAAA1 ', 'T0AAAA1,T0BBBB2', 'T0AAAA1 T0BBBB2', 'T', [TEAM], { id: TEAM }, 1, true]) {
    const dir = root(entry({ ...decided, workspace }));
    for (const teamId of [TEAM, workspace]) {
      const result = autoPostAllowed(dir, teamId);
      assert.equal(result.allowed, false, `${JSON.stringify(workspace)} asked about ${JSON.stringify(teamId)}`);
      assert.match(result.reason, /workspace/, JSON.stringify(workspace));
      assert.throws(() => requireAutoPostAllowed(dir, teamId), AutoPostRefused, JSON.stringify(workspace));
    }
  }
});

// Batch 16, task 26. Wrong implementation it catches: a reader that ignores the team asked about (the batch 15 reader
// allows every team once owner_allowed is true), or one that matches by prefix, by case folding or after trimming; and a
// requireAutoPostAllowed with no team that allows.
test('scoped: allowed only for the team the charter names; another team, or no team, is refused', () => {
  const dir = root(entry({ ...decided, workspace: TEAM }));
  assert.equal(autoPostAllowed(dir, TEAM).allowed, true);
  assert.doesNotThrow(() => requireAutoPostAllowed(dir, TEAM));
  for (const teamId of [OTHER, 'T0AAAA', 'T0AAAA12', 't0aaaa1', ' T0AAAA1', undefined, null, '']) {
    const result = autoPostAllowed(dir, teamId);
    assert.equal(result.allowed, false, JSON.stringify(teamId));
    assert.match(result.reason, new RegExp(`only in workspace ${TEAM}`), JSON.stringify(teamId));
    assert.throws(() => requireAutoPostAllowed(dir, teamId), AutoPostRefused, JSON.stringify(teamId));
  }
  assert.throws(() => requireAutoPostAllowed(dir), AutoPostRefused, 'no team asked about');
});

// Batch 16, task 26. Wrong implementation it catches: a reader that decides by the team first (a team equal to the
// charter's workspace allowed before owner_allowed is read), so the committed charter, which names no workspace, allows a
// caller that names no team; or a committed charter that carries the owner's line. Every team id the tests, the e2e and
// charter-decision.md use is asked about, and postDraft with its default root (the committed file) sends nothing.
test('the committed charter refuses every team asked about, and postDraft with its default root posts nothing', async () => {
  for (const teamId of [TEAM, OTHER, 'T0E2EA001', 'T0E2EB002', 'T0TESTWS1', undefined, null, '']) {
    assert.equal(autoPostAllowed(REPO_ROOT, teamId).allowed, false, JSON.stringify(teamId));
    assert.throws(() => requireAutoPostAllowed(REPO_ROOT, teamId), AutoPostRefused, JSON.stringify(teamId));
  }
  const poster = fakePoster();
  const customer = { id: 'cust-a', teamId: TEAM, helpChannels: ['C0HELPA'], itChannel: 'C0ITA' };
  const draft = { id: '20261120T000000000Z-0000abcd', customerId: 'cust-a', channel: 'C0HELPA', threadTs: '1700000000.000100', askerReply: 'Your mailbox is fine.', itNote: 'Mode: Fix card', problems: [], status: 'draft' };
  await assert.rejects(postDraft(draft, poster, customer, { auto: true }), AutoPostRefused);
  assert.equal(poster.calls.length, 0);
});

// Breaker r2, names: decided_by is the name the start log and charter-decision.md show. The invisible ones are written as
// escapes. U+200B, U+2060 and U+00AD are format characters that String.prototype.trim keeps. U+3164, U+FFA0, U+115F and
// U+1160 are Hangul fillers, letters by category that show nothing.
const INVISIBLE = ['​', '⁠', '­', 'ㅤ', 'ﾠ', ' ​⁠­ ', 'ᅟᅠ'];
const NO_NAME = ['', '   ', null, undefined, 42, ['Pat'], { name: 'Pat' }];
const NAMES = ['[ADMIN_NAME]', 'Pat', 'José', 'Zoë', '王芳', 'Ольга', 'محمد', 'प्रिया', 'tech-1'];
// a label a reader can see: every character outside printable ASCII as its code point
const shown = (v) => String(JSON.stringify(v)).replace(/[^\x20-\x7e]/g, (c) => `<U+${c.charCodeAt(0).toString(16).toUpperCase().padStart(4, '0')}>`);

// Breaker r2, names. Wrong implementations it catches: a check that only trims (the batch 15 one), so a decided_by of
// U+200B, U+2060 or U+00AD alone allows auto-posting and the start log names no one; one that strips U+200B alone; and
// the letter-or-digit rule alone, which takes the Hangul filler U+3164. Empty, blank and non-string names stay refused.
test('refused: decided_by with no visible letter or digit, empty, blank or not a string; the reason says a name is needed', () => {
  for (const by of [...INVISIBLE, ...NO_NAME]) {
    const dir = root(entry({ ...decided, workspace: TEAM, decided_by: by }));
    const result = autoPostAllowed(dir, TEAM);
    assert.equal(result.allowed, false, shown(by));
    assert.match(result.reason, /decided_by needs a name with at least one letter or digit/, shown(by));
    assert.throws(() => requireAutoPostAllowed(dir, TEAM), AutoPostRefused, shown(by));
  }
});

// Breaker r2, names. Wrong implementation it catches: a rule written for ASCII letters, which refuses a name in another
// script; and a reason that stops trimming the name.
test('allowed: a real name in any script, with an accent or a combining mark, trimmed in the reason', () => {
  for (const by of NAMES) {
    const dir = root(entry({ ...decided, workspace: TEAM, decided_by: `  ${by} ` }));
    assert.deepEqual(autoPostAllowed(dir, TEAM), { allowed: true, reason: `the owner allowed auto-posting (person "${by.trim().replace(/\s+/gu, ' ')}", 2026-11-20)` }, shown(by));
  }
});

// Breaker r3 N1: modifier letters alone, repeated or beside a default-ignorable (U+0640, U+07FA, U+02D0, U+30FC, U+02B0,
// U+3005, U+A015, U+FF70, U+16F93); and invented names holding one beside other letters (an okina, a katakana long-vowel
// mark, the repetition mark U+3005, a tatweel), which stay names. The same lists as outbox.test.js.
const MODIFIER_ONLY = ['\u0640', '\u07FA', '\u02D0', '\u30FC', '\u02B0', '\u3005', '\uA015', '\uFF70', '\u{16F93}', '\u02D0\u02D0\u02D0', ' \u0640\u200B ', '\u30FC\u3164'];
const WITH_MODIFIER = ['\u02BBIolana Kai', 'Le\u02BBa', '\u30EB\u30FC\u30B7\u30FC', '\u4F50\u3005\u6728 \u30E6\u30A6', '\u0645\u062D\u0640\u0645\u062F'];

// Breaker r3 N1. Wrong implementation it catches: the modifier-letter rule put in who() only (review and the outbox),
// so named(), which the charter reads decided_by with, still takes U+0640 alone and auto-posting is allowed with no one
// named. The honest names are still allowed.
test('refused: decided_by made only of modifier letters; allowed: a name holding one beside other letters', () => {
  for (const by of MODIFIER_ONLY) {
    const dir = root(entry({ ...decided, workspace: TEAM, decided_by: by }));
    const result = autoPostAllowed(dir, TEAM);
    assert.equal(result.allowed, false, shown(by));
    assert.match(result.reason, /decided_by needs a name with at least one letter or digit/, shown(by));
  }
  for (const by of WITH_MODIFIER) {
    const dir = root(entry({ ...decided, workspace: TEAM, decided_by: by }));
    assert.deepEqual(autoPostAllowed(dir, TEAM), { allowed: true, reason: `the owner allowed auto-posting (person "${by.trim().replace(/\s+/gu, ' ')}", 2026-11-20)` }, shown(by));
  }
});

// Breaker r3 N2: the outbox's own labels and spellings that read as one (upper case, U+200B inside, full-width letters, a
// no-break space); and invented names near a label that are not one. The same lists as outbox.test.js, shortened.
const LABEL_SPELLINGS = ['aegis', 'auto-post (owner charter)', 'a person (review post)', 'AEGIS', 'ae\u200Bgis', '\uFF41\uFF45\uFF47\uFF49\uFF53', 'a\u00A0person (review post)'];
const NEAR_LABELS = ['Aegis Lee', 'A. Person', '\u0391\u03B9\u03B3\u03AF\u03C2'];

// Breaker r3 N2. Wrong implementation it catches: the label rule put in who() only, so the charter takes aegis as the
// owner who allowed auto-posting. Invented names near a label stay allowed.
test('refused: decided_by that reads as one of the outbox\'s own labels; allowed: a name near one', () => {
  for (const by of LABEL_SPELLINGS) {
    const dir = root(entry({ ...decided, workspace: TEAM, decided_by: by }));
    assert.equal(autoPostAllowed(dir, TEAM).allowed, false, shown(by));
    assert.throws(() => requireAutoPostAllowed(dir, TEAM), AutoPostRefused, shown(by));
  }
  for (const by of NEAR_LABELS) {
    const dir = root(entry({ ...decided, workspace: TEAM, decided_by: by }));
    assert.deepEqual(autoPostAllowed(dir, TEAM), { allowed: true, reason: `the owner allowed auto-posting (person "${by.trim().replace(/\s+/gu, ' ')}", 2026-11-20)` }, shown(by));
  }
});

// Breaker r3 N3: a decided_by holding a control character, a line or paragraph separator or a bidirectional control (the
// start log prints it in the reason); and invented names spelled with a zero-width non-joiner or joiner, which stay names.
// The same lists as outbox.test.js, shortened.
const CONTROL = ['tech-1\n2026-12-13T09:00:00.000Z owner', 'x\u001b[2K\rowner', '\u0000a', 'tech-1\u0085owner', 'tech-1\u2028owner', '\u202Enimda', '\u2066tech-1\u2069'];
const JOINERS = ['\u0639\u0644\u06CC\u200C\u0631\u0636\u0627', '\u0DC1\u0DCA\u200D\u0DBB\u0DD3\u0DB8\u0DCF', '\u0D05\u0D28\u0D4D\u200D\u0D35\u0D30\u0D4D\u200D', '\u09B0\u200D\u09CD\u09AF\u09BE\u099A\u09C7\u09B2'];

// Breaker r3 N3. Wrong implementation it catches: the control rule put in who() only, so the charter takes a decided_by with
// a line break and the start log prints a second line under the owner's name. The joiner names stay allowed.
test('refused: decided_by holding a control character, a line separator or a bidirectional control; allowed: a name with a joiner', () => {
  for (const by of CONTROL) {
    const dir = root(entry({ ...decided, workspace: TEAM, decided_by: by }));
    assert.equal(autoPostAllowed(dir, TEAM).allowed, false, shown(by));
    assert.throws(() => requireAutoPostAllowed(dir, TEAM), AutoPostRefused, shown(by));
  }
  for (const by of JOINERS) {
    const dir = root(entry({ ...decided, workspace: TEAM, decided_by: by }));
    assert.deepEqual(autoPostAllowed(dir, TEAM), { allowed: true, reason: `the owner allowed auto-posting (person "${by.trim().replace(/\s+/gu, ' ')}", 2026-11-20)` }, shown(by));
  }
});

// Breaker r3 N2b: a decided_by that is a label spelled with a run of spaces or a space separator inside; and invented names
// with a no-break space or a double space, which are not labels. The same lists as outbox.test.js, shortened.
const LABEL_SPACED = ['a  person (review post)', 'auto-post\u00A0\u00A0(owner charter)', 'a\u1680person (review post)', '  aegis  '];
const SPACED_NAMES = ['Mary\u00A0Ann Lee', 'Jo  Ann Pike', '\u4F50\u3005\u6728\u3000\u30E6\u30A6'];

// Breaker r3 N2b. Wrong implementation it catches: collapsing runs of the ASCII space only, so the charter takes a label
// spelled with U+1680 as the owner who allowed auto-posting. The spaced names stay allowed.
test('refused: decided_by that is a label spelled with a run of spaces or a space separator; allowed: a spaced name that is not one', () => {
  for (const by of LABEL_SPACED) {
    const dir = root(entry({ ...decided, workspace: TEAM, decided_by: by }));
    assert.equal(autoPostAllowed(dir, TEAM).allowed, false, shown(by));
    assert.throws(() => requireAutoPostAllowed(dir, TEAM), AutoPostRefused, shown(by));
  }
  for (const by of SPACED_NAMES) {
    const dir = root(entry({ ...decided, workspace: TEAM, decided_by: by }));
    assert.deepEqual(autoPostAllowed(dir, TEAM), { allowed: true, reason: `the owner allowed auto-posting (person "${by.trim().replace(/\s+/gu, ' ')}", 2026-11-20)` }, shown(by));
  }
});

// Breaker r3 N3b. Wrong implementation it catches: adding U+206A to U+206F alone, so the charter takes a decided_by with an
// interlinear annotation anchor (U+FFF9). The joiner names stay allowed.
test('refused: decided_by holding a deprecated format character or an interlinear annotation character; allowed: a name with a joiner', () => {
  for (const by of ['tech\u206A1', '\uFFF9tech-1\uFFFAone\uFFFB', 'tech-1\u206F']) {
    const dir = root(entry({ ...decided, workspace: TEAM, decided_by: by }));
    assert.equal(autoPostAllowed(dir, TEAM).allowed, false, shown(by));
    assert.throws(() => requireAutoPostAllowed(dir, TEAM), AutoPostRefused, shown(by));
  }
  for (const by of JOINERS) {
    const dir = root(entry({ ...decided, workspace: TEAM, decided_by: by }));
    assert.equal(autoPostAllowed(dir, TEAM).allowed, true, shown(by));
  }
});

// Breaker r4 L and W, the charter's allowed reason. Wrong implementation it catches: a reason that prints decided_by as
// written, so aegis followed by U+2800 or a hyphen look-alike of the auto-post label reads as the outbox's own label, and
// a run of spaces in it is kept.
test('allowed: the reason marks decided_by as a typed name, a run of white space as one space', () => {
  for (const [by, shown] of [['aegis\u{2800}', 'person "aegis\u{2800}"'], ['auto\u{2010}post (owner charter)', 'person "auto\u{2010}post (owner charter)"'], ['  Jo  Ann\u{3000}Pike ', 'person "Jo Ann Pike"'], ['Pat "the" Lee', 'person "Pat \\"the\\" Lee"']]) {
    const dir = root(entry({ ...decided, workspace: TEAM, decided_by: by }));
    assert.deepEqual(autoPostAllowed(dir, TEAM), { allowed: true, reason: `the owner allowed auto-posting (${shown}, 2026-11-20)` });
  }
});
