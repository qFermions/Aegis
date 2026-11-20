'use strict';
// lookups.js: the reads the app makes before a session, keyed by the event envelope (apps/slack/DESIGN.md).
//
// runLookups({ customer, slackUserId }, deps) -> { log, identity, devices }. The directory is read first, by the
// envelope's user id; then each serial it assigns is read through devices.js. Nothing in the message text is used: the
// input takes no text, and any other field passed in is ignored. The log holds one entry per read,
// { kind: 'directory' | 'jamf' | 'fleet', query, ok, found, summary }, and nothing else; it is the only record a draft's
// claims are held to (claims.js), and only an entry with ok and found true backs one. found is false when the read ran
// and found no person or record, null when it failed. A failed or refused read is logged with ok false and its reason, and
// the run goes on.

const { makeDirectory } = require('./identity.js');
const { lookupDevices } = require('./devices.js');

// an fs error's code, not its message, so no local path reaches the log
const reason = (error) => (error && error.code) || (error && error.message) || 'no reason given';

async function runLookups({ customer, slackUserId }, deps = {}) {
  const log = [];
  const query = String(slackUserId).slice(0, 40);
  let identity = null;
  try {
    identity = makeDirectory(customer, deps).lookup(slackUserId);
    log.push({ kind: 'directory', query, ok: true, found: identity !== null, summary: identity
      ? `directory: account ${identity.account || 'not shown'} (${identity.display || 'no display name'}), ${identity.deviceSerials.length} device serial(s) assigned`
      : 'directory: no person with this Slack user id' });
  } catch (error) {
    log.push({ kind: 'directory', query, ok: false, found: null, summary: `directory: could not be read (${reason(error)})` });
  }
  const devices = identity && identity.deviceSerials.length ? await lookupDevices(customer, identity.deviceSerials, deps) : [];
  for (const d of devices) log.push({ kind: d.source, query: String(d.serial), ok: d.ok, found: d.ok ? d.found === true : null, summary: d.summary });
  return { log, identity, devices };
}

module.exports = { runLookups };
