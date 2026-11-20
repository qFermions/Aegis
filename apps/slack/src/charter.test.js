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
  assert.equal(autoPostAllowed(root(entry({ owner_allowed: true, decided_by: '[ADMIN_NAME]', decided_on: '2024-02-29' }))).allowed, true, 'a leap day is a date');
});

// Wrong implementation it catches: a reader that never allows (the switch could never be turned on by the owner).
test('allowed: owner_allowed exactly true with decided_by and decided_on filled', () => {
  const dir = root(entry({ owner_allowed: true, decided_by: '[ADMIN_NAME]', decided_on: '2026-11-20' }));
  assert.deepEqual(autoPostAllowed(dir), { allowed: true, reason: 'the owner allowed auto-posting ([ADMIN_NAME], 2026-11-20)' });
  assert.doesNotThrow(() => requireAutoPostAllowed(dir));
});
