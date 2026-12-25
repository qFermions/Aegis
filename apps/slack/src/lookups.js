'use strict';
// lookups.js: the reads the app makes before a session, keyed by the event envelope (apps/slack/DESIGN.md).
//
// runLookups({ customer, slackUserId }, deps) -> { log, identity, devices }. The directory is read first, by the
// envelope's user id; then each serial it assigns is read through devices.js. Nothing in the message text is used: the
// input takes no text, and any other field passed in is ignored. The log holds one entry per read,
// { kind: 'directory' | 'jamf' | 'fleet', query, ok, found, summary, values? }, and nothing else (values, on a found entry only, holds the
// checked fields a stated value is compared with, and is not in the prompt); it is the only record a draft's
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
      : 'directory: no person with this Slack user id',
    ...(identity ? { values: { account: identity.account || null, display: identity.display || null } } : {}) });
  } catch (error) {
    // breaker r4 F3: a directory file replaced after load is refused, not a failed read: it stops the lookups, and the app
    // makes it a problem on the review card, so the draft is never posted on its own
    if (error && error.refused) throw error;
    log.push({ kind: 'directory', query, ok: false, found: null, summary: `directory: could not be read (${reason(error)})` });
  }
  const devices = identity && identity.deviceSerials.length ? await lookupDevices(customer, identity.deviceSerials, deps) : [];
  for (const d of devices) log.push({ kind: d.source, query: String(d.serial), ok: d.ok, found: d.ok ? d.found === true : null, summary: d.summary, ...(d.ok && d.found === true ? { values: d.values } : {}) });
  // the values are for the claim checks only; the prompt prints devices, so they are left off there
  return { log, identity, devices: devices.map(({ values, ...d }) => d) };
}

// Batch 16, task 21: the lookup kinds a customer has set up, and one line per kind for the lookups block the session
// reads: checked and what it found, or could not be checked and why (the log's own summaries, which hold no secret and
// no local path). A kind the customer has not set up is named apart, never as could not be checked.
const LABELS = { directory: 'the directory', jamf: 'Jamf', fleet: 'Fleet' };
const DEVICE_KINDS = ['jamf', 'fleet'];
// every customer but a guides-only one has a directory (config.js); a device kind is set up when its settings are present,
// as devices.js reads
const setUpKinds = (customer) => (customer && customer.guidesOnly ? [] : ['directory', ...DEVICE_KINDS.filter((k) => Boolean(customer && customer.devices && customer.devices[k]))]);

// Why a kind has no entry at all. devices.js logs every serial for every kind set up, so a device kind with no entry
// after a directory read that found the person means the directory assigned no serial.
function neverRan(kind, log) {
  const dir = log.find((e) => e.kind === 'directory');
  if (kind === 'directory' || !dir) return 'no read of it is in the log';
  if (!dir.ok) return 'the directory could not be read, so no device serial was known';
  if (!dir.found) return 'the directory holds no record of this person, so no device serial was known';
  return 'the directory assigns this person no device serial';
}

function kindLines(customer, log) {
  const entries = Array.isArray(log) ? log : [];
  const kinds = setUpKinds(customer);
  const lines = kinds.map((kind) => {
    const mine = entries.filter((e) => e.kind === kind);
    const ok = mine.filter((e) => e.ok);
    const failed = mine.filter((e) => !e.ok).map((e) => e.summary).join('; ');
    if (!ok.length) return `${LABELS[kind]}: could not be checked: ${failed || neverRan(kind, entries)}`;
    const found = ok.every((e) => e.found) ? 'found the record' : ok.some((e) => e.found) ? 'found some records and not others' : 'found no record';
    const others = mine.length - ok.length;
    return `${LABELS[kind]}: checked, ${found}${others ? `; ${others} other read${others > 1 ? 's' : ''} could not be checked: ${failed}` : ''}`;
  });
  const absent = DEVICE_KINDS.filter((k) => !kinds.includes(k)).map((k) => LABELS[k]);
  return absent.length ? [...lines, `Not set up for this company, so not checked: ${absent.join(', ')}`] : lines;
}

// Batch 16, task 22: the sentences the reply carries word for word about the app's lookups. When every one ran and the
// directory knows the asker and a device, one short sentence that names them (fix round 2: what each found is the note's, and
// was 25 to 37 words of noise to the asker); else what each one found and which could not be checked, with why. Made here from the log, so a session neither words them nor leaves one out; no text of a
// summary goes in (it holds serials and the account). Worded to pass contract.js replyChecks and claims.js as they are:
// the short sentence says
// neither "I checked" nor the directory first, which read as a claim that each read found a record; "staff list" where the directory found no one, since "directory" there reads as a claim that it did; what was not found
// in a sentence of its own; and no "devices" beside "could not check", which names Jamf and Fleet both. A device not in
// Jamf is no fault on Windows or ChromeOS, so the line says what Jamf is for ("lists" there reads as a claim). lookups.test.js
// runs it on every log runLookups can make.
const list = (items, word) => (items.length > 2 ? `${items.slice(0, -1).join(', ')} ${word} ${items[items.length - 1]}` : items.join(` ${word} `));
const yours = (n, all, short) => (all === 1 ? 'your device' : n === all ? `your ${n} devices` : short || `${n} of your ${all} devices`);
// two kinds hold some of the devices, and not the same ones (breaker CL2)
const apart = (groups) => groups.filter(([n, all]) => n < all).length > 1;
// The short line for a log where every read ran and the directory knows the asker and a device, else ''. kinds: the device
// kinds set up, or those the log holds: where the line stands they are the same, so claims.js, which is given a log only,
// makes the same line.
function shortLine(log, kinds = DEVICE_KINDS.filter((k) => log.some((e) => e && e.kind === k))) {
  const dir = log.find((e) => e && e.kind === 'directory');
  const stands = dir && dir.ok && dir.found && kinds.length && kinds.every((k) => log.some((e) => e.kind === k)) && log.every((e) => e.ok);
  return stands ? `My checks for you covered ${list([...kinds.map((k) => LABELS[k]), LABELS.directory], 'and')}.` : '';
}
function checkedLine(customer, log) {
  const entries = Array.isArray(log) ? log : [];
  const kinds = setUpKinds(customer).filter((k) => k !== 'directory');
  const dir = entries.find((e) => e.kind === 'directory');
  const unread = kinds.filter((k) => !entries.some((e) => e.kind === k)).map((k) => LABELS[k]);
  // [how many devices, of how many, the kinds whose reads of them pass the test]: two kinds share a group only when it is
  // the same devices, or all of them
  const byDevices = (test, order = kinds) => {
    const groups = new Map();
    for (const kind of order) {
      const all = entries.filter((e) => e.kind === kind);
      const mine = all.filter(test);
      const which = mine.length === all.length ? 'all' : mine.map((e) => e.query).join(' ');
      if (mine.length) groups.set(which, [mine.length, all.length, [...(groups.get(which) || [0, 0, []])[2], LABELS[kind]]]);
    }
    return [...groups.values()];
  };
  // each group in words: where its kinds are apart the second count is said short, and with short the first too
  const say = (groups, words, short) => groups.map(([n, all, labels], i) => words(n, all, labels, i && apart(groups) ? (all === 2 ? 'the other' : `${n}`) : short && `${n}`));
  if (!dir) return `I could not look you up in ${list(['the directory', ...unread], 'or')} because the lookups did not run.`;
  const so = unread.length ? `, so I could not check ${list(unread, 'or')}` : '';
  if (!dir.ok) return `I could not look you up in the directory because the lookup failed${so}.`;
  if (!dir.found) return `I could not find you on the staff list${so}.`;
  const short = shortLine(entries, kinds);
  if (short) return short;
  const inMdm = byDevices((e) => e.ok && e.found);
  // Jamf last, so that "which is for Apple devices" can only be read of Jamf
  const notInMdm = byDevices((e) => e.ok && !e.found, [...kinds].reverse());
  // a kind with only some reads failed comes first, so its count is not read as the next kind's too
  const unreadable = byDevices((e) => !e.ok).sort((a, b) => (a[0] === a[1]) - (b[0] === b[1]));
  const found = say(inMdm, (n, all, labels, short) => `${yours(n, all, short)} in ${list(labels, 'and')}`);
  const counted = inMdm.some(([n, all]) => n < all) && [inMdm, notInMdm, unreadable].some(apart);
  const missing = say(notInMdm, (n, all, labels, short) => `${yours(n, all, short)} in ${list(labels, 'or')}`, counted);
  const apple = entries.some((e) => e.kind === 'jamf' && e.ok && !e.found) ? ', which is for Apple devices' : '';
  const failed = say(unreadable, (n, all, labels, short) => `${list(labels, 'or')}${n === all ? '' : ` for ${short || `${n} of the ${all}`}`}`);
  const rest = [
    ...(missing.length ? [`could not find ${list(missing, 'or')}${apple}`] : []),
    ...(failed.length ? [`could not check ${list(failed, 'or')} because the lookup failed`] : []),
  ];
  return `I found ${list(['your account in the directory', ...found], 'and')}${so && `, but it lists no device for you${so}`}.${rest.length ? ` I ${rest.join(', and ')}.` : ''}`;
}

module.exports = { runLookups, setUpKinds, kindLines, checkedLine, shortLine };
