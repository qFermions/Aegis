'use strict';
require('../../../scripts/adapters/socket-tripwire.js');
// outbox.test.js: the local outbox of drafts (batch 15, apps/slack/DESIGN.md). Every result is a draft; a person edits,
// approves or rejects it, and every change is in its history with who and when.
// Run: node --test apps/slack/src/outbox.test.js

const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');

const { Outbox, OutboxError, named } = require('./outbox.js');

const made = [];
test.after(() => { for (const d of made) fs.rmSync(d, { recursive: true, force: true }); });
function outbox() {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'aegis-slack-outbox-'));
  made.push(d);
  return { dir: d, box: new Outbox(d) };
}
const DRAFT = { customerId: 'cust-a', threadKey: 'T0AAAA1:C0HELPA:1700000000.000100', channel: 'C0HELPA', threadTs: '1700000000.000100', askerReply: 'Your mailbox is fine.', itNote: 'Mode: Fix card', lookups: [], problems: [] };

// Wrong implementation it catches: add() that keeps a status or history given by the caller, so a result could enter the
// outbox already approved; and files written with the default mode.
test('add makes a draft with its first history entry; get and list read it back', () => {
  const { dir, box } = outbox();
  const d = box.add({ ...DRAFT, status: 'approved', history: [{ action: 'approved' }] });
  assert.match(d.id, /^[0-9]{8}T[0-9]{9}Z-[0-9a-f]{8}$/);
  assert.equal(d.status, 'draft');
  assert.deepEqual(d.history.map((h) => [h.action, h.by]), [['drafted', 'aegis']]);
  assert.deepEqual(box.get(d.id), d);
  assert.deepEqual(box.list().map((x) => x.id), [d.id]);
  assert.deepEqual(box.list({ status: 'approved' }), []);
  if (process.platform !== 'win32') assert.equal(fs.statSync(path.join(dir, 'outbox', `${d.id}.json`)).mode & 0o777, 0o600);
});

// Wrong implementation it catches: an edit that keeps an approved draft approved, so text no person approved is posted;
// and history entries without who.
test('the life cycle: edit, approve, edit again resets the approval, approve, mark posted; every change in the history', () => {
  const { box } = outbox();
  const { id } = box.add(DRAFT);
  box.edit(id, { askerReply: 'Your mailbox is fine; a technician will look next.' }, 'tech-1');
  assert.equal(box.approve(id, 'tech-1').status, 'approved');
  const edited = box.edit(id, { itNote: 'changed note' }, 'tech-2');
  assert.equal(edited.status, 'draft', 'an edit takes the approval back');
  box.approve(id, 'tech-2');
  const posted = box.markPosted(id, { auto: false, reply: { channel: 'C0HELPA', ts: '1700000005.000100' } });
  assert.equal(posted.status, 'posted');
  assert.equal(posted.askerReply, 'Your mailbox is fine; a technician will look next.');
  assert.equal(posted.itNote, 'changed note');
  assert.deepEqual(posted.history.map((h) => [h.action, h.by]), [['drafted', 'aegis'], ['edited', 'tech-1'], ['approved', 'tech-1'], ['edited', 'tech-2'], ['approved', 'tech-2'], ['posted', 'a person (review post)']]);
  assert.ok(posted.history.every((h) => !Number.isNaN(Date.parse(h.at))), 'every entry says when');
  assert.deepEqual(posted.history[1].fields, ['askerReply']);
});

// Wrong implementation it catches: approve() with no name, a second approval or a reject after posting, a draft with no
// reply approved, an auto post marked on a draft no switch allowed, and an id with a path in it read from outside the
// outbox folder.
test('refusals: no name, wrong status, empty reply, a path as an id', () => {
  const { box, dir } = outbox();
  const { id } = box.add(DRAFT);
  assert.throws(() => box.approve(id, ''), OutboxError);
  assert.throws(() => box.approve(id, '   '), OutboxError);
  assert.throws(() => box.edit(id, { askerReply: 'x' }, ''), OutboxError);
  assert.throws(() => box.markPosted(id, { auto: false }), /not approved/);
  const empty = box.add({ ...DRAFT, askerReply: '' });
  assert.throws(() => box.approve(empty.id, 'tech-1'), /no reply/);
  box.reject(id, 'tech-1');
  assert.throws(() => box.approve(id, 'tech-1'), /rejected/);
  assert.throws(() => box.edit(id, { askerReply: 'x' }, 'tech-1'), /rejected/);
  assert.throws(() => box.markPosted(id, { auto: true }), /rejected/);
  const auto = box.add(DRAFT);
  assert.equal(box.markPosted(auto.id, { auto: true, reply: { channel: 'C0HELPA', ts: '1.2' } }).history.at(-1).by, 'auto-post (owner charter)');
  assert.throws(() => box.reject(auto.id, 'tech-1'), /posted/);
  fs.writeFileSync(path.join(dir, 'secret.json'), '{"status":"approved"}');
  assert.equal(box.get('../secret'), null);
  assert.throws(() => box.approve('../secret', 'tech-1'), /no draft/);
  assert.equal(box.get('20261120T000000000Z-00000000'), null);
});

// Batch 16, task 24, item 5. Wrong implementation it catches: timings written as a history entry (a reviewer would read
// a change no person made) or through change(), which refuses a draft that is no longer a draft; and a draft that loses
// its text or status when its timings are set.
test('setTimings writes the draft\'s phase timings once it is stored, with no history entry', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'aegis-slack-outbox-timings-'));
  try {
    const box = new Outbox(dir);
    const { id } = box.add(DRAFT);
    box.approve(id, 'tech-1');
    const timings = { receivedAt: '2026-12-13T10:00:00.000Z', lookupsRanAt: null, seconds: { messageToLookups: null, lookupsToAnswer: null, checks: null, store: 0.004, total: 0.004 } };
    box.setTimings(id, timings);
    const d = box.get(id);
    assert.deepEqual(d.timings, timings);
    assert.equal(d.status, 'approved');
    assert.equal(d.askerReply, DRAFT.askerReply);
    assert.deepEqual(d.history.map((h) => h.action), ['drafted', 'approved']);
    assert.throws(() => box.setTimings('20260101T000000000Z-00000000', timings), /no draft/);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

// Breaker r1 G1. Wrong implementation it catches: the id check made in review.js only (or in change() only), so the
// review page and the app, which call the outbox with the URL's id or the stored one, still read a copied, renamed or
// hand-written file as a draft and approve, reject, mark posted, mark post unclear or time a draft through it.
test('a file whose draft id is not its own name is refused by every read and change, and no file is written through it', () => {
  const { dir, box } = outbox();
  const a = box.add(DRAFT);
  const folder = path.join(dir, 'outbox');
  const original = path.join(folder, `${a.id}.json`);
  const copyId = `${a.id.slice(0, -8)}${a.id.endsWith('ffffffff') ? '00000000' : 'ffffffff'}`;
  const copy = path.join(folder, `${copyId}.json`);
  fs.copyFileSync(original, copy);
  const before = fs.readFileSync(original, 'utf8');
  const calls = {
    get: () => box.get(copyId),
    list: () => box.list(),
    edit: () => box.edit(copyId, { askerReply: 'x' }, 'tech-1'),
    approve: () => box.approve(copyId, 'tech-1'),
    reject: () => box.reject(copyId, 'tech-1'),
    markPosted: () => box.markPosted(copyId, { auto: true }),
    markPostUnclear: () => box.markPostUnclear(copyId, 'tech-1', 'reset'),
    clearPost: () => box.clearPost(copyId, 'tech-1'),
    setTimings: () => box.setTimings(copyId, {}),
  };
  const refused = (what) => (e) => e instanceof OutboxError && e.message.includes(`${copyId}.json is not draft ${copyId}: it holds ${what}`) && e.message.includes(`move it out of the outbox folder (${folder})`);
  for (const [name, call] of Object.entries(calls)) assert.throws(call, refused(`draft "${a.id}"`), name);
  assert.equal(fs.readFileSync(original, 'utf8'), before, 'the draft it names is unchanged');
  assert.equal(fs.readFileSync(copy, 'utf8'), before, 'nothing was written through the copy');
  assert.deepEqual(fs.readdirSync(folder).sort(), [`${a.id}.json`, `${copyId}.json`].sort(), 'no lock and no other file');

  fs.writeFileSync(copy, '{"status":"approved"}'); // written by hand, with no id at all
  assert.throws(() => box.get(copyId), refused('no draft id'));
  fs.rmSync(copy);
  assert.deepEqual(box.list().map((d) => d.id), [a.id], 'the list reads again once the file is gone');
});

// Breaker r2, names: the name a person gives with --by, or in the review page's name field, goes into the draft's history.
// The invisible ones are written as escapes. U+200B, U+2060 and U+00AD are format characters that String.prototype.trim
// keeps. U+3164, U+FFA0, U+115F and U+1160 are Hangul fillers, letters by category that show nothing.
const INVISIBLE = ['​', '⁠', '­', 'ㅤ', 'ﾠ', ' ​⁠­ ', 'ᅟᅠ'];
const NO_NAME = ['', '   ', null, undefined, 42, ['Pat'], { name: 'Pat' }];
const NAMES = ['[ADMIN_NAME]', 'Pat', 'José', 'Zoë', '王芳', 'Ольга', 'محمد', 'प्रिया', 'tech-1'];
// a label a reader can see: every character outside printable ASCII as its code point
const shown = (v) => String(JSON.stringify(v)).replace(/[^\x20-\x7e]/g, (c) => `<U+${c.charCodeAt(0).toString(16).toUpperCase().padStart(4, '0')}>`);

// Breaker r2, names. Wrong implementations it catches: who() that only trims (the batch 15 one), so review approve --by
// with U+200B alone approves and the history names no one; one that strips U+200B alone; and the letter-or-digit rule
// alone, which takes the Hangul filler U+3164. Every change a person makes is refused, and nothing is written.
test('refused: a name with no visible letter or digit, empty, blank or not a string, for every change a person makes', () => {
  const { box } = outbox();
  const { id } = box.add(DRAFT);
  const refused = (e) => e instanceof OutboxError && e.message.includes('--by <name>: a name needs at least one letter or digit');
  for (const by of [...INVISIBLE, ...NO_NAME]) {
    assert.throws(() => box.edit(id, { askerReply: 'x' }, by), refused, `edit by ${shown(by)}`);
    assert.throws(() => box.approve(id, by), refused, `approve by ${shown(by)}`);
    assert.throws(() => box.reject(id, by), refused, `reject by ${shown(by)}`);
    assert.throws(() => box.clearPost(id, by), refused, `clear by ${shown(by)}`);
  }
  const d = box.get(id);
  assert.deepEqual([d.status, d.askerReply, d.history.map((h) => h.action)], ['draft', DRAFT.askerReply, ['drafted']]);
});

// Breaker r2, names. Wrong implementation it catches: a rule written for ASCII letters, which refuses a person whose name
// is in another script; and a history that keeps the spaces around a name.
test('a real name in any script approves, and the history keeps it trimmed', () => {
  const { box } = outbox();
  for (const by of NAMES) {
    const { id } = box.add(DRAFT);
    assert.equal(box.approve(id, ` ${by}  `).history.at(-1).by, by, shown(by));
  }
});

// Breaker r3 N1: modifier letters (general category Lm) are letters by category that a reader takes for marks: U+0640 the
// Arabic tatweel, U+07FA the NKo lajanyalan, U+02D0 the length mark, U+30FC the katakana long-vowel mark, and U+02B0,
// U+3005, U+A015, U+FF70 and U+16F93 (outside the basic plane), alone, repeated, or beside a default-ignorable.
const MODIFIER_ONLY = ['\u0640', '\u07FA', '\u02D0', '\u30FC', '\u02B0', '\u3005', '\uA015', '\uFF70', '\u{16F93}', '\u02D0\u02D0\u02D0', ' \u0640\u200B ', '\u30FC\u3164'];
// Names that hold a modifier letter beside other letters (invented): an okina U+02BB before Latin letters, a katakana name
// with U+30FC, the repetition mark U+3005 in a Japanese family name, a tatweel inside an Arabic name.
const WITH_MODIFIER = ['\u02BBIolana Kai', 'Le\u02BBa', '\u30EB\u30FC\u30B7\u30FC', '\u4F50\u3005\u6728 \u30E6\u30A6', '\u0645\u062D\u0640\u0645\u062F'];

// Breaker r3 N1. Wrong implementation it catches: a list of the four code points the breaker named (U+0640, U+07FA,
// U+02D0, U+30FC), so U+02B0, U+3005 or U+16F93 alone still approves and the history names no one.
test('refused: a name made only of modifier letters, for every change a person makes, and by named()', () => {
  const { box } = outbox();
  const { id } = box.add(DRAFT);
  const refused = (e) => e instanceof OutboxError && e.message.includes('--by <name>: a name needs at least one letter or digit');
  for (const by of MODIFIER_ONLY) {
    assert.equal(named(by), false, `named(${shown(by)})`);
    assert.throws(() => box.edit(id, { askerReply: 'x' }, by), refused, `edit by ${shown(by)}`);
    assert.throws(() => box.approve(id, by), refused, `approve by ${shown(by)}`);
    assert.throws(() => box.reject(id, by), refused, `reject by ${shown(by)}`);
    assert.throws(() => box.clearPost(id, by), refused, `clear by ${shown(by)}`);
  }
  const d = box.get(id);
  assert.deepEqual([d.status, d.askerReply, d.history.map((h) => h.action)], ['draft', DRAFT.askerReply, ['drafted']]);
});

// Breaker r3 N1, the honest control. Wrong implementation it catches: refusing any name that holds a modifier letter, so a
// person whose name has an okina, a katakana long-vowel mark, the repetition mark U+3005 or a tatweel is refused.
test('a name holding a modifier letter beside other letters approves, in several scripts', () => {
  const { box } = outbox();
  for (const by of WITH_MODIFIER) {
    assert.equal(named(by), true, `named(${shown(by)})`);
    const { id } = box.add(DRAFT);
    assert.equal(box.approve(id, ` ${by} `).history.at(-1).by, by, shown(by));
  }
});

// Breaker r3 N2: the labels the outbox writes as who made a change no person made, and spellings that read as one of them
// once default-ignorables are removed, compatibility forms mapped (NFKC), spaces trimmed and case folded: upper case,
// padded, U+200B or U+2060 inside, full-width letters or brackets, a no-break space U+00A0.
const LABEL_SPELLINGS = ['aegis', 'auto-post (owner charter)', 'a person (review post)', 'AEGIS', 'Aegis', '  aegis ', 'ae\u200Bgis', 'aegis\u2060', '\uFF41\uFF45\uFF47\uFF49\uFF53', 'AUTO-POST (OWNER CHARTER)', 'auto-post \uFF08owner charter\uFF09', 'A Person (Review Post)', 'a\u00A0person (review post)'];
// Invented names near a label that are not one: a label's word with more, the Greek and katakana spellings of the word.
const NEAR_LABELS = ['Aegis Lee', 'Agis', 'A. Person', 'Pat (review lead)', '\u0391\u03B9\u03B3\u03AF\u03C2', '\u30A4\u30FC\u30B8\u30B9'];
const isLabel = /--by <name>: .*the outbox's own label/;

// Breaker r3 N2. Wrong implementation it catches: the labels compared exactly as typed, so AEGIS, aegis with U+200B inside
// or in full-width letters still records the outbox as the one who approved, edited, rejected or cleared.
test('refused: a name that reads as one of the outbox\'s own labels, for every change a person makes, and by named()', () => {
  const { box } = outbox();
  const { id } = box.add(DRAFT);
  const refused = (e) => e instanceof OutboxError && isLabel.test(e.message);
  for (const by of LABEL_SPELLINGS) {
    assert.equal(named(by), false, `named(${shown(by)})`);
    assert.throws(() => box.edit(id, { askerReply: 'x' }, by), refused, `edit by ${shown(by)}`);
    assert.throws(() => box.approve(id, by), refused, `approve by ${shown(by)}`);
    assert.throws(() => box.reject(id, by), refused, `reject by ${shown(by)}`);
    assert.throws(() => box.clearPost(id, by), refused, `clear by ${shown(by)}`);
  }
  const d = box.get(id);
  assert.deepEqual([d.status, d.askerReply, d.history.map((h) => h.action)], ['draft', DRAFT.askerReply, ['drafted']]);
});

// Breaker r3 N2, the list kept with the code. Wrong implementations it catches: a list typed apart from the code that
// writes the labels, which drifts (add() writing a label the list does not hold), so the label a history really shows is
// taken as a person's name; and markPostUnclear() taking any name, so a label app.js or review.js passes that the list
// does not hold is written unseen.
test('every label the outbox writes into a history is refused as a name, and markPostUnclear takes only those labels', () => {
  const { box } = outbox();
  const machine = [];
  for (const [label, auto] of [['a person (review post)', false], ['auto-post (owner charter)', true]]) {
    const { id } = box.add(DRAFT);
    if (!auto) box.approve(id, 'tech-1');
    box.markPostUnclear(id, label, 'reset');
    box.clearPost(id, 'tech-1', { attempt: 0 });
    const d = box.markPosted(id, { auto, reply: { channel: 'C0HELPA', ts: '1.2' } });
    machine.push(...d.history.filter((h) => h.by !== 'tech-1').map((h) => h.by));
  }
  assert.equal(machine.length, 6, 'drafted, post unclear and posted, for each post');
  for (const by of new Set(machine)) {
    assert.equal(named(by), false, `named(${by})`);
    const { id } = box.add(DRAFT);
    assert.throws(() => box.approve(id, by), isLabel, by);
  }
  const { id } = box.add(DRAFT);
  assert.throws(() => box.markPostUnclear(id, 'tech-1', 'reset'), OutboxError);
  assert.deepEqual(box.get(id).history.map((h) => h.action), ['drafted'], 'nothing written');
});

// Breaker r3 N2, the honest control. Wrong implementation it catches: refusing a name that holds a label (a substring
// match), so the invented Aegis Lee is refused.
test('a name near one of the outbox\'s labels but not one approves, in several scripts', () => {
  const { box } = outbox();
  for (const by of NEAR_LABELS) {
    assert.equal(named(by), true, `named(${shown(by)})`);
    const { id } = box.add(DRAFT);
    assert.equal(box.approve(id, by).history.at(-1).by, by, shown(by));
  }
});

// Breaker r3 N3: control characters (general category Cc: C0, DEL and C1, so a line feed, a carriage return, ESC, NUL,
// BEL, TAB, NEL), the line and paragraph separators U+2028 and U+2029, and the bidirectional controls U+202A to U+202E
// and U+2066 to U+2069. A line break in a name prints a second history line in review show; a right-to-left override
// shows a name reversed.
const CONTROL = ['tech-1\n2026-12-13T09:00:00.000Z owner approved', 'tech-1\r2026-12-13T09:00:00.000Z owner', 'x\u001b[2K\r2026-12-14T00:00:00.000Z owner', '\u0000a', 'tech-1\u0007', 'tech\t1', 'tech-1\u007F', 'tech-1\u0085owner', 'tech-1\u009B2K', 'tech-1\u2028owner', 'tech-1\u2029owner', '\u202Enimda', 'tech\u202A1', '\u202Btech-1', 'tech\u202C1', '\u202Dtech-1', '\u2066tech-1\u2069', '\u2067tech-1', '\u2068tech-1'];
// Invented names that hold a zero-width non-joiner (U+200C) or joiner (U+200D), as Persian, Sinhala, Malayalam and Bengali
// spelling does: format characters, but not controls, and part of the name.
const JOINERS = ['\u0639\u0644\u06CC\u200C\u0631\u0636\u0627', '\u0DC1\u0DCA\u200D\u0DBB\u0DD3\u0DB8\u0DCF', '\u0D05\u0D28\u0D4D\u200D\u0D35\u0D30\u0D4D\u200D', '\u09B0\u200D\u09CD\u09AF\u09BE\u099A\u09C7\u09B2'];
const isControl = /--by <name>: a name holds no control character, line break or bidirectional control/;

// Breaker r3 N3. Wrong implementation it catches: refusing line breaks only (LF, CR, U+2028, U+2029), so ESC, NUL, a C1
// control or a right-to-left override still goes into the history as it is.
test('refused: a name holding a control character, a line or paragraph separator or a bidirectional control, for every change a person makes, and by named()', () => {
  const { box } = outbox();
  const { id } = box.add(DRAFT);
  const refused = (e) => e instanceof OutboxError && isControl.test(e.message);
  for (const by of CONTROL) {
    assert.equal(named(by), false, `named(${shown(by)})`);
    assert.throws(() => box.edit(id, { askerReply: 'x' }, by), refused, `edit by ${shown(by)}`);
    assert.throws(() => box.approve(id, by), refused, `approve by ${shown(by)}`);
    assert.throws(() => box.reject(id, by), refused, `reject by ${shown(by)}`);
    assert.throws(() => box.clearPost(id, by), refused, `clear by ${shown(by)}`);
  }
  const d = box.get(id);
  assert.deepEqual([d.status, d.askerReply, d.history.map((h) => h.action)], ['draft', DRAFT.askerReply, ['drafted']]);
});

// Breaker r3 N3, the honest control. Wrong implementation it catches: refusing every format character (general category
// Cf), so a name spelled with a zero-width non-joiner or joiner is refused.
test('a name holding a zero-width joiner or non-joiner approves, in several scripts', () => {
  const { box } = outbox();
  for (const by of JOINERS) {
    assert.equal(named(by), true, `named(${shown(by)})`);
    const { id } = box.add(DRAFT);
    assert.equal(box.approve(id, by).history.at(-1).by, by, shown(by));
  }
});

// Breaker r3 N2b: a label spelled with a run of spaces, or with space separators inside (two no-break spaces, two
// ideographic spaces, an em space beside a space, U+1680, which NFKC leaves as it is, a narrow no-break space beside a
// space, U+200B between two spaces). The review page shows any such run as one space, so it reads as the label.
const LABEL_SPACED = ['a  person (review post)', 'auto-post  (owner charter)', 'a person  (review  post)', '  aegis  ', 'a\u00A0 person (review post)', 'auto-post\u00A0\u00A0(owner charter)', 'a\u3000\u3000person (review post)', 'a\u2003 person (review post)', 'a\u1680person (review post)', 'a \u1680 person (review post)', 'auto-post\u202F (owner charter)', 'auto-post (owner \u200B charter)'];
// Invented names with a no-break space, a double space, an ideographic space or an em space, none of them a label.
const SPACED_NAMES = ['Mary\u00A0Ann Lee', 'Jo  Ann Pike', 'Aegis\u00A0Lee', 'Pat  (review lead)', '\u4F50\u3005\u6728\u3000\u30E6\u30A6', 'Le\u02BBa\u2003Kai'];

// Breaker r3 N2b. Wrong implementation it catches: collapsing runs of the ASCII space only, so a label spelled with U+1680
// (a space separator NFKC does not map) still records the outbox as the one who approved.
test('refused: a label spelled with a run of spaces or a space separator inside, for every change a person makes, and by named()', () => {
  const { box } = outbox();
  const { id } = box.add(DRAFT);
  const refused = (e) => e instanceof OutboxError && isLabel.test(e.message);
  for (const by of LABEL_SPACED) {
    assert.equal(named(by), false, `named(${shown(by)})`);
    assert.throws(() => box.edit(id, { askerReply: 'x' }, by), refused, `edit by ${shown(by)}`);
    assert.throws(() => box.approve(id, by), refused, `approve by ${shown(by)}`);
    assert.throws(() => box.reject(id, by), refused, `reject by ${shown(by)}`);
    assert.throws(() => box.clearPost(id, by), refused, `clear by ${shown(by)}`);
  }
  const d = box.get(id);
  assert.deepEqual([d.status, d.askerReply, d.history.map((h) => h.action)], ['draft', DRAFT.askerReply, ['drafted']]);
});

// Breaker r3 N2b, the honest control. Wrong implementation it catches: refusing any name with a run of spaces or a space
// other than U+0020, so the invented Mary Ann Lee typed with a no-break space is refused. The name is kept as typed.
test('a name with a no-break space, a double space or another space separator that is not a label approves, kept as typed', () => {
  const { box } = outbox();
  for (const by of SPACED_NAMES) {
    assert.equal(named(by), true, `named(${shown(by)})`);
    const { id } = box.add(DRAFT);
    assert.equal(box.approve(id, by).history.at(-1).by, by, shown(by));
  }
});

// Breaker r3 N3b: the deprecated format characters U+206A to U+206F and the interlinear annotation characters U+FFF9 to
// U+FFFB, inside or around an invented name, and inside a label (refused for the character before it is read as a label).
// The honest control is the joiner test above: names with a zero-width joiner or non-joiner still approve.
const FORMAT_CONTROL = ['tech\u206A1', 'tech-1\u206B', '\u206Ctech-1', 'te\u206Dch-1', 'tech-1\u206E', '\u206Ftech-1', '\uFFF9tech-1\uFFFAone\uFFFB', 'tech-1\uFFF9', 'tech\uFFFA1', 'tech-1\uFFFB', 'ae\u206Agis'];

// Breaker r3 N3b. Wrong implementations it catches: adding U+206A to U+206F alone, so an interlinear annotation anchor
// (U+FFF9) still goes into the history; and adding U+FFF9 to U+FFFB alone, so U+206A does.
test('refused: a name holding a deprecated format character or an interlinear annotation character, for every change a person makes, and by named()', () => {
  const { box } = outbox();
  const { id } = box.add(DRAFT);
  const refused = (e) => e instanceof OutboxError && isControl.test(e.message);
  for (const by of FORMAT_CONTROL) {
    assert.equal(named(by), false, `named(${shown(by)})`);
    assert.throws(() => box.edit(id, { askerReply: 'x' }, by), refused, `edit by ${shown(by)}`);
    assert.throws(() => box.approve(id, by), refused, `approve by ${shown(by)}`);
    assert.throws(() => box.reject(id, by), refused, `reject by ${shown(by)}`);
    assert.throws(() => box.clearPost(id, by), refused, `clear by ${shown(by)}`);
  }
  const d = box.get(id);
  assert.deepEqual([d.status, d.askerReply, d.history.map((h) => h.action)], ['draft', DRAFT.askerReply, ['drafted']]);
});

// Breaker r4 L. Wrong implementation it catches: the kind written for a person's entries only (or for the outbox's only),
// so an entry with no kind reads as a person's or a label by its spelling; and change() that writes an entry the code
// gave no kind, or a kind of outbox under a name that is not one of its labels.
test('each history entry records who made it by kind: a person through who(), the outbox through its labels; change() takes no other', () => {
  const { box } = outbox();
  const d = box.add(DRAFT);
  box.edit(d.id, { askerReply: 'A new reply.' }, 'Pat');
  box.approve(d.id, 'Pat');
  box.markPostUnclear(d.id, 'a person (review post)', 'a reset');
  box.clearPost(d.id, 'Pat', { attempt: 0 });
  box.markPosted(d.id, { reply: { ts: '1700000001.000001' } });
  assert.deepEqual(box.get(d.id).history.map((h) => [h.action, h.by, h.kind]), [['drafted', 'aegis', 'outbox'], ['edited', 'Pat', 'person'], ['approved', 'Pat', 'person'], ['post unclear', 'a person (review post)', 'outbox'], ['cleared after a look in the thread', 'Pat', 'person'], ['posted', 'a person (review post)', 'outbox']]);
  const r = box.add(DRAFT);
  box.reject(r.id, 'Pat');
  assert.deepEqual(box.get(r.id).history.at(-1).kind, 'person');
  for (const entry of [{ by: 'Pat', action: 'approved' }, { by: 'Pat', kind: 'owner', action: 'approved' }, { by: 'Pat', kind: 'outbox', action: 'approved' }]) {
    assert.throws(() => box.change(r.id, ['rejected'], () => entry), OutboxError, JSON.stringify(entry));
  }
  assert.equal(box.get(r.id).history.length, 2, 'nothing written');
});
