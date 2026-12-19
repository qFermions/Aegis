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

// breaker r4 F3 (batch 16): the file is read again at each lookup, so one replaced after load (a link or a hard link to
// another customer's file, another file moved into its place, a folder above it made a link) would give another customer's
// people. It is refused when it is a link, has a second name, or is not the file loadConfig recorded: expected is its
// device and inode as loaded (null when it could not be read then); undefined, for a customer not from loadConfig, checks
// the link and the name only. A refusal is marked, so runLookups stops on it and the app makes it a problem.
function readOwn(file, expected, who) {
  const refuse = (why) => { const e = new Error(`the directory file of ${who} ${why}; restart the app to check it again`); e.refused = true; throw e; };
  if (fs.lstatSync(file).isSymbolicLink()) refuse('is a link');
  const fd = fs.openSync(file, fs.constants.O_RDONLY | (fs.constants.O_NOFOLLOW || 0));
  try {
    const s = fs.fstatSync(fd, { bigint: true });
    if (s.nlink > 1n) refuse('has more than one name (a hard link)');
    if (expected !== undefined && `${s.dev}:${s.ino}` !== expected) refuse('is not the file loaded with the config (replaced or moved after load)');
    return fs.readFileSync(fd, 'utf8');
  } finally {
    fs.closeSync(fd);
  }
}

function FakeDirectory(file, { expected, who = 'this customer' } = {}) {
  const people = JSON.parse(readOwn(file, expected, who));
  if (!people || typeof people !== 'object' || Array.isArray(people)) throw new Error('the fake directory file is not an object of people keyed by Slack user id');
  return Object.freeze({
    kind: 'fake',
    lookup(slackUserId) {
      if (typeof slackUserId !== 'string' || !USER_ID.test(slackUserId)) throw new Error('the lookup key is not a Slack user id; only the event envelope\'s user id is accepted');
      const p = Object.hasOwn(people, slackUserId) ? people[slackUserId] : null;
      if (!p || typeof p !== 'object') return null;
      // a serial listed twice, in any case (devices.js compares them so), is one device
      const serials = (Array.isArray(p.deviceSerials) ? p.deviceSerials.filter((s) => typeof s === 'string') : [])
        .filter((s, i, all) => all.findIndex((x) => x.toUpperCase() === s.toUpperCase()) === i);
      return Object.freeze({ account: text(p.account), display: text(p.display), deviceSerials: Object.freeze(serials) });
    },
  });
}

// deps is part of the shared interface; the fake needs none.
function makeDirectory(customer, deps = {}) {
  const kind = customer && customer.directory ? customer.directory.kind : undefined;
  if (kind !== 'fake') throw new Error(`directory kind ${JSON.stringify(kind)} is not supported; only the fake directory exists`);
  return FakeDirectory(customer.directory.file, { expected: customer.directoryId, who: customer.id });
}

module.exports = { makeDirectory, FakeDirectory, USER_ID };
