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
