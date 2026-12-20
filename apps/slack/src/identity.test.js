'use strict';
// identity.test.js: who asked, read from the customer's own directory by the Slack user id of the event envelope
// (apps/slack/DESIGN.md, src/identity.js). Each test names the wrong implementation it catches.

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const { makeTempDir } = require('../../../scripts/temp-dir.js');
const { makeDirectory, FakeDirectory } = require('./identity.js');

const FIXTURES = path.join(__dirname, '..', 'fixtures', 'directory');
const customerA = { id: 'customer-a', directory: { kind: 'fake', file: path.join(FIXTURES, 'customer-a.json') } };
const customerB = { id: 'customer-b', directory: { kind: 'fake', file: path.join(FIXTURES, 'customer-b.json') } };

// Catches: a lookup that returns the raw record (extra fields, or a list shared with the file's own object) instead of
// the three fields the interface names.
test('a known Slack user id gives the account, the display name and the serials the directory assigns', () => {
  const person = makeDirectory(customerA).lookup('UA0000001');
  assert.deepEqual(person, { account: 'person-a1@example.com', display: 'Placeholder Person A1', deviceSerials: ['FAKEA1MAC0001', 'FAKEA1WIN0002'] });
});

// Catches: a lookup that answers an unknown id with a default person, or throws instead of saying "nobody".
test('an unknown Slack user id gives null', () => {
  assert.equal(makeDirectory(customerA).lookup('UA0000099'), null);
});

// Catches: one directory shared by every customer (all files merged), which would let customer A's thread see
// customer B's person.
test('a user id of customer B is not found in customer A\'s directory, and is in B\'s', () => {
  assert.equal(makeDirectory(customerA).lookup('UB0000001'), null);
  assert.equal(makeDirectory(customerB).lookup('UB0000001').account, 'person-b1@example.net');
});

// Catches: a plain key lookup with no shape check, which would find a person by a name or an address taken from
// message text when the file happens to hold one as a key; and a prototype key such as __proto__.
test('a name, an address or a prototype key is refused as a lookup key, even when the file holds it', () => {
  const dir = makeTempDir('aegis-slack-identity-');
  try {
    const file = path.join(dir, 'odd.json');
    fs.writeFileSync(file, JSON.stringify({
      'person-a1@example.com': { account: 'person-a1@example.com', display: 'by address', deviceSerials: [] },
      'Placeholder Person A1': { account: 'person-a1@example.com', display: 'by name', deviceSerials: [] },
    }));
    const directory = FakeDirectory(file);
    for (const key of ['person-a1@example.com', 'Placeholder Person A1', '__proto__', 'constructor', '', 'ua0000001', 42, null]) {
      assert.throws(() => directory.lookup(key), /not a Slack user id/, `key ${JSON.stringify(key)}`);
    }
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

// Catches: a factory that falls back to the fake (or to nothing) for a kind it does not know, so a misconfigured
// customer would silently read the wrong directory.
test('an unknown or missing directory kind is refused', () => {
  assert.throws(() => makeDirectory({ id: 'x', directory: { kind: 'ldap', file: customerA.directory.file } }), /directory kind/);
  assert.throws(() => makeDirectory({ id: 'x' }), /directory kind/);
});

// Catches: a lookup that hands out the directory's own arrays, so a caller that edits the serials list changes what
// the next lookup returns (the directory is read-only).
test('changing a returned person does not change the directory', () => {
  const directory = makeDirectory(customerA);
  const first = directory.lookup('UA0000001');
  try { first.deviceSerials.push('FAKEZZ'); } catch { /* a frozen list is fine too */ }
  assert.deepEqual(directory.lookup('UA0000001').deviceSerials, ['FAKEA1MAC0001', 'FAKEA1WIN0002']);
});

// Catches: a person record whose fields are not the expected types passed through as they are (a serial list that is a
// string, an account that is an object).
test('fields of the wrong type come back empty, never as they are', () => {
  const dir = makeTempDir('aegis-slack-identity-');
  try {
    const file = path.join(dir, 'odd.json');
    fs.writeFileSync(file, JSON.stringify({ UA0000005: { account: { x: 1 }, display: 7, deviceSerials: 'FAKEA1MAC0001' } }));
    assert.deepEqual(FakeDirectory(file).lookup('UA0000005'), { account: null, display: null, deviceSerials: [] });
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
