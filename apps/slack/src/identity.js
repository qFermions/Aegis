'use strict';
// identity.js: who asked, read from the customer's own directory (apps/slack/DESIGN.md).
//
// makeDirectory(customer, deps) returns a read-only { lookup(slackUserId) }. lookup takes the user id from the Slack
// event envelope and nothing else: a name or an address taken from message text is refused by its shape, so a message
// can never choose whose record is read. It returns { account, display, deviceSerials } or null.
//
// Only the fake kind exists in batch 15: FakeDirectory(file) reads a JSON file of placeholder people keyed by Slack
// user id. Any other kind is refused, never served by the fake.

const fs = require('node:fs');

// Slack user ids: U or W, then capital letters and digits.
const USER_ID = /^[UW][A-Z0-9]{2,20}$/;

const text = (v) => (typeof v === 'string' ? v : null);

function FakeDirectory(file) {
  const people = JSON.parse(fs.readFileSync(file, 'utf8'));
  if (!people || typeof people !== 'object' || Array.isArray(people)) throw new Error('the fake directory file is not an object of people keyed by Slack user id');
  return Object.freeze({
    kind: 'fake',
    lookup(slackUserId) {
      if (typeof slackUserId !== 'string' || !USER_ID.test(slackUserId)) throw new Error('the lookup key is not a Slack user id; only the event envelope\'s user id is accepted');
      const p = Object.hasOwn(people, slackUserId) ? people[slackUserId] : null;
      if (!p || typeof p !== 'object') return null;
      const serials = Array.isArray(p.deviceSerials) ? p.deviceSerials.filter((s) => typeof s === 'string') : [];
      return Object.freeze({ account: text(p.account), display: text(p.display), deviceSerials: Object.freeze(serials) });
    },
  });
}

// deps is part of the shared interface; the fake needs none.
function makeDirectory(customer, deps = {}) {
  const kind = customer && customer.directory ? customer.directory.kind : undefined;
  if (kind !== 'fake') throw new Error(`directory kind ${JSON.stringify(kind)} is not supported; only the fake directory exists`);
  return FakeDirectory(customer.directory.file);
}

module.exports = { makeDirectory, FakeDirectory, USER_ID };
