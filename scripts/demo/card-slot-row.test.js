'use strict';
require('../adapters/socket-tripwire.js');
// card-slot-row.test.js: batch 13, task 1. The slot row batch 12d proposed: the desk shows "fix-card-slots", a row that
// fails a card with a part over its slot and names the part, its words and its slot (answer.js PARTS budgets, cardSlots).
// It sits right after fix-card-words and, like the three card rows, is left off an answer that rightly has no card. It
// only refuses more: no other row changes. The shape check names the same slots in the same words (one source).
// Run: node --test scripts/demo/card-slot-row.test.js

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const answer = require('./answer.js');
const shape = require('./shape-check.js');

const FIX = path.join(__dirname, 'fixtures', 'batch13');
const read = (name) => fs.readFileSync(path.join(FIX, name), 'utf8');
const rowOf = (a) => answer.answerChecks(a).find((r) => r.check === 'fix-card-slots');

// Wrong implementations this catches: a row that reads only the total (the 110-word card passes it); a row that names
// no part, so a tech cannot see which slot to cut.
test('the slot row fails a card within 150 words that has one part over its slot, and names that part', () => {
  const r = rowOf(read('card-slot-over.md'));
  assert.ok(r, 'the row is shown');
  assert.equal(r.verdict, 'fail');
  assert.equal(r.detail, '"What\'s wrong" has 17 words, its slot is 12');
  assert.equal(answer.answerChecks(read('card-slot-over.md')).find((x) => x.check === 'fix-card-words').verdict, 'pass', 'the 150-word row still passes it');
});

// Wrong implementation this catches: a row that stops at the first part over (a tech fixes one and is sent back again).
test('the slot row names every part over its slot, and passes a card that keeps them all', () => {
  const over = rowOf(read('card-over-150.md'));
  assert.equal(over.verdict, 'fail');
  for (const label of ["What's wrong", 'Do this', 'Done when', 'Stop if', 'Tell the user now']) assert.match(over.detail, new RegExp(`"${label}" has \\d+ words`));
  assert.doesNotMatch(over.detail, /Tell the user when done/);
  assert.equal(rowOf(read('card-right.md')).verdict, 'pass');
});

// Wrong implementations this catches: a row shown on an Engineer or Ask first answer that rightly has no card (batch
// 12d's owner decision for the card rows); a row that passes a Fix card answer with no card.
test('the slot row sits after fix-card-words and follows the card rows: left off with no card in another mode', () => {
  const checks = answer.answerChecks(read('card-right.md')).map((r) => r.check);
  assert.equal(checks.indexOf('fix-card-slots'), checks.indexOf('fix-card-words') + 1);
  for (const name of ['engineer-right.md', 'ask-first-right.md', 'incident-right.md']) assert.equal(rowOf(read(name)), undefined, name);
  const noCard = 'Mode: Fix card\nRestart the laptop.\n';
  assert.equal(rowOf(noCard).verdict, 'fail');
});

// The breaker's minor slot gap: one 45-word step passed while the "Do this" total stayed within 70, though the format
// and the send-back give each step at most STEP_BUDGET words. Wrong implementation this catches: a slot reader that
// holds only the total, so one step can take the whole slot.
test('a step over its own budget is named, even when the "Do this" total keeps its slot', () => {
  const long = 'Plug the laptop straight into the screen with the HDMI cable from the spare shelf, then restart the screen from its power button, wait for the input menu, choose the HDMI input by hand and read the model and firmware number from its settings page aloud';
  const card = read('card-right.md').replace(/^2\. .*\n3\. .*\n/m, `2. ${long}.\n`);
  const c = answer.fixCard(card);
  assert.ok(answer.cardSlots(c).find((s) => s.key === 'doThis').words <= 70, 'the total keeps its slot');
  const r = rowOf(card);
  assert.equal(r.verdict, 'fail');
  assert.match(r.detail, /^step 2 of "Do this" has 46 words, its budget is 14$/);
  assert.deepEqual(shape.shapeFaults(card).map((f) => f.id), ['card-slot-over-budget']);
});

// Wrong implementation this catches: the shape check and the desk row worded or counted apart (a tech and a session told
// two different things about one card).
test('the shape check names the slots in the row\'s own words', () => {
  const a = read('card-over-150.md');
  assert.equal(shape.shapeFaults(a).find((f) => f.id === 'card-slot-over-budget').detail, rowOf(a).detail);
});
