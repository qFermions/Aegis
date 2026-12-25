'use strict';
// outbox.js: the local outbox (batch 15, apps/slack/DESIGN.md). Every session's result is a draft here; nothing is posted
// from it unless a person approved it (or the auto-post switch is on, which the owner's charter must allow). One JSON
// file per draft under <state folder>/outbox, mode 0600. Every change is appended to the draft's history with who and when.
// Status: draft, then approved or rejected; approved, then posted. An edit takes an approval back, since the approval was
// given to the old text.
// Commercial package 1: every write to a draft is made under its lock. A person's edit and approval name the review code of
// what they read (approval.js), and each of its two messages has a record of its own (delivery.js), written before it is
// sent, so what may be in Slack is never sent again until a person looked there.

const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

const { writePrivate, readJson } = require('./threads.js');
const { revisionOf, destinationsOf, reviewCode, approvalProblem, noteProblem } = require('./approval.js');
const { MESSAGES, SendLog, deliveryOf, uncertain, noteLeft, shownState, channelsOf, inChannels, foundWith, settleWith, clearWith } = require('./delivery.js');

class OutboxError extends Error {
  constructor(message) { super(message); this.name = 'OutboxError'; }
}

// the creation time to the millisecond, so a listing is in the order the drafts were made
const ID = /^[0-9]{8}T[0-9]{9}Z-[0-9a-f]{8}$/;
const newId = () => `${new Date().toISOString().replace(/[-:.]/g, '')}-${crypto.randomBytes(4).toString('hex')}`;
// A person's name has a letter or digit that shows (breaker r2): trim() keeps format characters such as U+200B, U+2060 and
// U+00AD, and the Hangul fillers (U+3164 and three more) are letters that show nothing, so default-ignorables do not count.
// Nor do modifier letters (breaker r3 N1, general category Lm): U+0640, U+02D0 or U+30FC alone reads as a mark; beside
// other letters, as an okina or a katakana long-vowel mark, they are part of a name and the other letters count.
// The labels the outbox writes as who made a change no person made (breaker r3 N2): add() and markPosted() write them,
// markPostUnclear() takes only them, and no person's name may read as one, compared with format characters removed,
// compatibility forms mapped (NFKC), each run of white space or space separators made one space (breaker r3 N2b: the
// review page shows a run as one space, and NFKC leaves U+1680 as it is), trimmed and case folded (lower, upper, lower,
// as paths.js foldCase does).
const LABELS = Object.freeze({ drafted: 'aegis', autoPost: 'auto-post (owner charter)', reviewPost: 'a person (review post)' });
const fold = (s) => s.replace(/\p{DI}/gu, '').normalize('NFKC').replace(/[\s\p{Zs}]+/gu, ' ').trim().toLowerCase().toUpperCase().toLowerCase();
const LABEL_OF = new Map(Object.values(LABELS).map((l) => [fold(l), l]));
// '' when v can stand in a draft's history as a person's name, else what is wrong with it
const nameProblem = (v) => {
  if (typeof v !== 'string' || !/(?![\p{DI}\p{Lm}])[\p{L}\p{N}]/u.test(v)) return 'a name needs at least one letter or digit, and a modifier letter alone (such as U+02D0 or U+30FC) is not one';
  // breaker r3 N3: a line break would print a second history line in review show, a right-to-left override shows the name
  // reversed; N3b: the deprecated format characters U+206A to U+206F and the interlinear annotation characters U+FFF9
  // to U+FFFB are refused with them. The zero-width joiner and non-joiner are not in this set: some scripts spell names
  // with them
  if (/[\p{Cc}\u2028\u2029\u202A-\u202E\u2066-\u2069\u206A-\u206F\uFFF9-\uFFFB]/u.test(v)) return 'a name holds no control character, line break or bidirectional control';
  const label = LABEL_OF.get(fold(v));
  return label ? `"${label}" is the outbox's own label for a change no person made, not a person's name` : '';
};
const named = (v) => !nameProblem(v);
// breaker r4 F: text from an asker, a model or a directory, written for a terminal with each character it would act on
// shown as <U+XXXX>: every control but tab (line breaks too), the line and paragraph separators, the bidirectional
// controls, U+206A to U+206F and U+FFF9 to U+FFFB
const visible = (s) => String(s).replace(/(?!\t)[\p{Cc}\u{2028}\u{2029}\p{Bidi_Control}\u{206A}-\u{206F}\u{FFF9}-\u{FFFB}]/gu, (c) => `<U+${c.codePointAt(0).toString(16).toUpperCase().padStart(4, '0')}>`);
// breaker r4 L and W: who made a history entry, as review show, the page and the charter print it. The outbox's own entry
// prints its label; a person's name prints marked as typed (quoted, each run of white space one space, a quote or a
// backslash escaped, controls visible), so no name reads as a label or runs into the row around it. An entry with no kind
// (written before kinds were) is a person's unless its name is exactly a label.
const typedName = (name) => `person "${visible(String(name).replace(/\s+/gu, ' ').replace(/["\\]/g, '\\$&'))}"`;
const shownBy = (h) => (h.kind !== 'person' && Object.values(LABELS).includes(h.by) ? h.by : typedName(h.by));
// A history entry says who made it by kind (breaker r4 L): a person's, through who(), or the outbox's own, under one of
// its labels. who() also refuses a name longer than the review page's field takes (breaker r4 W).
const who = (by) => {
  const why = nameProblem(by) || (by.length > 80 ? 'a name is at most 80 characters, as the review page takes' : '');
  if (why) throw new OutboxError(`say who you are with --by <name>: ${why}`);
  return { by: by.trim(), kind: 'person' };
};
const ours = (label) => ({ by: label, kind: 'outbox' });

// A file made whole or not at all, and only when none has its name: no reader finds it empty, and a lock read as empty would
// look like one whose process is gone. A volume with no hard links gets the plain exclusive write.
function createWhole(file, text) {
  const tmp = `${file}.${crypto.randomBytes(6).toString('hex')}.tmp`;
  fs.writeFileSync(tmp, text, { flag: 'wx', mode: 0o600 });
  try { fs.linkSync(tmp, file); } catch (e) {
    if (!['ENOTSUP', 'EOPNOTSUPP', 'ENOSYS', 'EPERM'].includes(e.code)) throw e;
    fs.writeFileSync(file, text, { flag: 'wx', mode: 0o600 });
  } finally { fs.rmSync(tmp, { force: true }); }
}
const readText = (file) => { try { return fs.readFileSync(file, 'utf8'); } catch (e) { if (e.code === 'ENOENT') return null; throw e; } };
// the process a lock's text names, while it runs, else null
// the locks of posts that ended in this process and kept their hold: its own number in them says nothing any more
const ENDED = new Set();
const livePid = (text) => {
  if (ENDED.has(text)) return null;
  const pid = Number((/\bpid (\d+)\b/.exec(text || '') || [])[1]);
  if (!pid) return null;
  try { process.kill(pid, 0); } catch (e) { if (e.code !== 'EPERM') return null; }
  return pid;
};
// A person's edit or approval names the review code of what they read: refused when the draft, or where it goes, is not
// that any more, so nobody writes over or approves a change they did not see.
const requireRead = (d, { code, customer }) => {
  if (!code) throw new OutboxError(`say what you read with --code <review code>: the first row of review show ${d.id} names it`);
  const now = reviewCode(d, customer);
  if (now === null) throw new OutboxError(`draft ${d.id} goes nowhere as it is: ${destinationsOf(d, customer).why}`);
  if (code === now) return;
  const last = d.history.at(-1);
  throw new OutboxError(`draft ${d.id} is not what you read: it is revision ${revisionOf(d)} now${last ? ` (${shownBy(last)} ${last.action} at ${last.at})` : ''}, or where it goes changed. Read it again (review show ${d.id}, or reload the page) and use the review code it shows`);
};
// new texts for a draft: one revision more, and any approval is taken back. Returns the names of what changed
const setTexts = (d, { askerReply, itNote }) => {
  const fields = [];
  if (typeof askerReply === 'string') { d.askerReply = askerReply; fields.push('askerReply'); }
  if (typeof itNote === 'string') { d.itNote = itNote; fields.push('itNote'); }
  if (!fields.length) throw new OutboxError('nothing to edit: give a new reply or a new note');
  d.revision = revisionOf(d) + 1;
  d.status = 'draft';
  delete d.approval;
  return fields;
};
// the ts of a message as Slack gives it, or inside the link its Copy link gives, which must name the channel; else null
const messageTs = (given, channel) => {
  const s = String(given || '').trim();
  const link = /\/archives\/([A-Z0-9]+)\/p(\d{10})(\d{6})(?:[?#]|$)/.exec(s);
  if (link) return link[1] === channel ? `${link[2]}.${link[3]}` : null;
  return /^\d{10}\.\d{6}$/.test(s) ? s : null;
};
// A look is about one attempt: whoever looked before the message was tried again has not seen that one.
const requireLook = (id, m, r, attempt) => {
  if (String(attempt) === String(r.attempt)) return;
  throw new OutboxError(`${attempt === undefined ? 'say which attempt you looked for' : `attempt ${attempt} is not the one that is open now`}: the ${MESSAGES[m]} of draft ${id} may be in Slack${inChannels(r)} from attempt ${r.attempt}${r.at ? `, made at ${r.at}` : ''}. Look again now, then run ${settleWith(id, m, r)}`);
};

const movedOn = (id) => `someone else cleared, changed or posted draft ${id} a moment ago: look at it again with review show ${id}`;

class Outbox {
  constructor(stateDir) {
    this.dir = path.join(stateDir, 'outbox');
    this.log = new SendLog(stateDir);
  }

  file(id) { return path.join(this.dir, `${id}.json`); }

  // A file's name is its draft's id (breaker r1 G1): every read and change goes through here, and the callers lock, change
  // and mark by the id inside, so a file copied or renamed under another id would post, approve or mark the draft it names.
  get(id) {
    if (!ID.test(String(id))) return null;
    const d = readJson(this.file(id));
    if (d !== null && d.id !== String(id)) {
      const holds = typeof d.id === 'string' ? `draft ${JSON.stringify(d.id.slice(0, 40))}` : 'no draft id';
      throw new OutboxError(`the outbox file ${id}.json is not draft ${id}: it holds ${holds}, so it was copied, renamed or written by hand. Nothing is read, approved, edited, rejected, posted or marked through it, and the list of drafts is refused while it is there: move it out of the outbox folder (${this.dir})`);
    }
    return d;
  }

  list({ status } = {}) {
    let names = [];
    try { names = fs.readdirSync(this.dir); } catch { return []; }
    return names.filter((n) => n.endsWith('.json') && ID.test(n.slice(0, -5))).sort().map((n) => this.get(n.slice(0, -5)))
      .filter((d) => d && (!status || d.status === status));
  }

  // the record that counts for each of a draft's messages
  delivery(d) {
    const out = deliveryOf(d, this.log.records());
    // a post cut before messages had records of their own left only its lock: its reply may be out. An auto post of that
    // time left a draft nobody approved
    if (!out.reply && !d.approval && (d.status === 'approved' || (d.status === 'draft' && !Number.isInteger(d.revision)))) {
      const held = this.lockText(d.id);
      if (held !== null && !/ change\n$/.test(held) && !livePid(held)) out.reply = { attempt: 0, state: 'unclear', channel: d.channel, ...(d.status === 'draft' ? { auto: true } : {}), why: 'a post of it was cut' };
    }
    return out;
  }

  // The log starts before the folder's first draft with a numbered revision: a folder that holds one and has no log was moved
  // or restored without it.
  startLog() {
    if (this.log.exists() || this.drafts().some((x) => Number.isInteger(x.revision))) return;
    fs.mkdirSync(this.dir, { recursive: true, mode: 0o700 });
    this.log.start();
  }

  add(draft) {
    const { status, history, id, revision, approval, delivery, ...fields } = draft; // a caller never sets these
    const d = { id: newId(), ...fields, askerReply: String(fields.askerReply || ''), itNote: String(fields.itNote || ''), lookups: fields.lookups || [], problems: fields.problems || [], revision: 1, status: 'draft', history: [{ at: new Date().toISOString(), ...ours(LABELS.drafted), action: 'drafted' }] };
    this.startLog();
    writePrivate(this.file(d.id), d);
    return d;
  }

  // apply returns one history entry, or several made in this one write
  change(id, from, apply) {
    const d = this.get(id);
    if (!d) throw new OutboxError(`no draft with id ${String(id).slice(0, 40)}`);
    if (!from.includes(d.status)) throw new OutboxError(`draft ${id} is ${d.status}, not ${from.join(' or ')}`);
    const entries = [apply(d)].flat();
    if (!entries.every((e) => (e.kind === 'person' && named(e.by)) || (e.kind === 'outbox' && Object.values(LABELS).includes(e.by)))) throw new OutboxError('a history entry is made by a person, through who(), or by the outbox under one of its own labels');
    for (const entry of entries) d.history.push({ at: new Date().toISOString(), ...entry });
    writePrivate(this.file(id), d);
    return d;
  }

  // A person's change holds the draft's lock file for its read, change and write (breaker r4 R): refused while a post or
  // another person's change holds it (code review r1 F5: a post in flight would find the draft changed after its reply
  // went out, and a held post is looked at in its thread and cleared first), and its own lock removed when it ends.
  personChange(id, from, apply) {
    if (!this.get(id)) throw new OutboxError(`no draft with id ${String(id).slice(0, 40)}`); // before a lock file is named by it
    let unlock;
    try { unlock = this.lock(id, ' change'); } catch (e) {
      if (e.code === 'EEXIST') throw new OutboxError(this.heldByChange(id) || `draft ${id} is being posted, or a post of it failed or was cut and may have reached Slack: it is not changed until that post ends, or a person looked and said what they saw: ${this.look(id)}`);
      throw e;
    }
    try { return this.change(id, from, apply); } finally { unlock(); }
  }

  // What a person does about a post that failed or was cut: where to look, and what to run for what they saw.
  look(id) {
    const d = this.get(id);
    const { reply, note } = this.delivery(d);
    const went = this.went(d);
    const open = uncertain(reply) ? reply : went === null ? { attempt: 0, state: 'unclear' } : null;
    if (open) return `look in its thread first; if the reply is there, run ${foundWith(id, 'reply', open)}; only if the reply is not there, run ${clearWith(id, open)}`;
    if (uncertain(note)) return `look for its IT note${inChannels(note)}, then run ${settleWith(id, 'note', note)}`;
    return `${went}, so once that run has ended, run ${clearWith(id)}`;
  }

  // What a cut post is known to have sent. A record is written before each call to Slack, so with none open nobody has to
  // look; null for a draft from before messages had records, which show nothing.
  went(d) {
    const { reply, note } = this.delivery(d);
    if (reply && reply.state === 'sent') return `its reply is in Slack already (message ${reply.ts})`;
    if (d.status === 'posted') return 'it was posted already';
    if (!Number.isInteger(d.revision)) return null;
    return note && note.state === 'sent' ? `its IT note is in Slack already (message ${note.ts}), its reply is not` : 'nothing of it was sent';
  }

  // Whether review clear frees this draft with nobody having to look first: a change that was cut, a post that was cut and
  // left no message open, or a reply that is in Slack on a draft not marked so.
  clearFrees(d) {
    const held = this.lockText(d.id);
    if (d.status === 'rejected' || (held !== null && livePid(held))) return false;
    if (held !== null && / change\n$/.test(held)) return true;
    const { reply, note } = this.delivery(d);
    if (uncertain(reply) || uncertain(note)) return false;
    return held !== null || Boolean(reply && reply.state === 'sent' && d.status !== 'posted');
  }

  // A post that is over and keeps its hold, so a person can settle it while this process runs on.
  postEnded(hold) { ENDED.add(hold.text); }

  // A draft whose reply is in Slack, or with a message that may be, is not edited, approved or rejected any more. With only
  // the IT note out, its text alone stays as it is: the reply can still be sent or stopped.
  requireUnsent(d, { itNote } = {}) {
    const { reply, note } = this.delivery(d);
    for (const [m, r] of [['reply', reply], ['note', note]]) {
      if (uncertain(r)) throw new OutboxError(`the ${MESSAGES[m]} of draft ${d.id} may be in Slack already, so the draft is not changed: look${inChannels(r) || ' there'}, then run ${settleWith(d.id, m, r)}`);
    }
    if (reply && reply.state === 'sent') throw new OutboxError(`the reply of draft ${d.id} is in Slack already (message ${reply.ts}), so the draft is not changed; if this file is older than that post, run ${clearWith(d.id)} to record it as posted`);
    if (note && note.state === 'sent' && typeof itNote === 'string') throw new OutboxError(`the IT note of draft ${d.id} is in Slack already (message ${note.ts}), so it is not edited`);
  }

  // seen: { code, customer }, the review code the person read and the customer as the config has it now. The CLI and the
  // page always give it.
  edit(id, texts = {}, by, seen = null) {
    const person = who(by);
    this.startLog();
    return this.personChange(id, ['draft', 'approved'], (d) => {
      this.requireUnsent(d, texts);
      if (seen) requireRead(d, seen);
      return { ...person, action: 'edited', fields: setTexts(d, texts) };
    });
  }

  // seen: as edit's, with edits, the texts the person changed on the page before they pressed Approve: saved and approved in
  // one write, so no other change comes between. An approval made without seen covers nothing, and postDraft refuses it.
  // A posted draft is approved only for an IT note that is not out, when no approval covers that note any more.
  approve(id, by, seen = null) {
    const person = who(by);
    const edits = (seen && seen.edits) || {};
    const now = this.get(id);
    // the same press twice is one approval
    if (seen && now && now.status === 'approved' && now.approval && now.approval.by === person.by && now.approval.from === seen.code
      && !approvalProblem(now, seen.customer) && Object.entries(edits).every(([k, v]) => now[k] === v)) return now;
    this.startLog();
    const left = seen && now && noteLeft(now, this.delivery(now));
    return this.personChange(id, left ? ['posted'] : ['draft', 'approved'], (d) => {
      const { reply, note } = this.delivery(d);
      if (left) {
        if (uncertain(note)) throw new OutboxError(`the IT note of draft ${id} may be in Slack already: look${inChannels(note) || ' there'}, then run ${settleWith(id, 'note', note)}`);
        if (!noteLeft(d, { reply, note }) || !noteProblem(d, seen.customer, reply)) throw new OutboxError(`draft ${id} is posted, and its IT note is approved or in Slack already`);
        if (Object.keys(edits).length) throw new OutboxError(`the reply of draft ${id} is in Slack already, so its texts stay as they are: approve its IT note as it is, or post one by hand and run ${foundWith(id, 'note')}`);
      } else this.requireUnsent(d, edits);
      // approved again only when the approval no longer covers what would be sent
      if (d.status === 'approved' && !(seen && approvalProblem(d, seen.customer))) throw new OutboxError(`draft ${id} is approved, not draft`);
      if (seen) requireRead(d, seen);
      const entries = Object.keys(edits).length ? [{ ...person, action: 'edited', fields: setTexts(d, edits) }] : [];
      if (!left && d.askerReply.trim() === '') throw new OutboxError(`draft ${id} has no reply to the asker; edit one in before approving`);
      if (!left) d.status = 'approved';
      // numbered now, so a folder that holds this draft reads as one this version wrote to
      if (seen) d.revision = revisionOf(d);
      if (seen) d.approval = { code: reviewCode(d, seen.customer), from: seen.code, revision: revisionOf(d), by: person.by, at: new Date().toISOString(), to: destinationsOf(d, seen.customer) };
      return [...entries, { ...person, action: 'approved', ...(left ? { fields: ['itNote'] } : {}), ...(seen ? { revision: revisionOf(d), code: d.approval.code } : {}) }];
    });
  }

  // A reject sends nothing, so it needs no code; one that names a code (the page's) is refused when the draft is not that.
  reject(id, by, seen = null) {
    const person = who(by);
    return this.personChange(id, ['draft', 'approved'], (d) => {
      this.requireUnsent(d);
      if (seen) requireRead(d, seen);
      d.status = 'rejected';
      delete d.approval;
      return { ...person, action: 'rejected' };
    });
  }

  lockFile(id) { return path.join(this.dir, `${id}.posting`); }
  lockText(id) { return readText(this.lockFile(id)); }

  // One post or one person's change of a draft at a time: a lock file beside it, made only when none is there (O_EXCL, so
  // two processes cannot both make it), naming the process and, for a change, the word change. Its text is never used twice. Returns
  // the function that removes it, while it is still this one, with the text it holds.
  lock(id, what = '') {
    const file = this.lockFile(id);
    const text = `${new Date().toISOString()} pid ${process.pid} ${crypto.randomBytes(8).toString('hex')}${what}\n`;
    createWhole(file, text);
    return Object.assign(() => { if (this.lockText(id) === text) fs.rmSync(file, { force: true }); }, { text });
  }

  lockPost(id) {
    try { return this.lock(id); } catch (e) {
      if (e.code === 'EEXIST') throw new OutboxError(this.heldByChange(id) || `draft ${id} is being posted by another run, or a post of it failed or was cut and may have reached Slack: ${this.look(id)}, and post again`);
      throw e;
    }
  }

  // The refusal when a person's change holds the draft's lock, or '' when a post does (or the lock is gone). A change whose
  // process is gone was cut: its write is all or nothing, so the draft is as it was or as that change left it, and a
  // person frees it with review clear. Not taken over by the next change: two runs that both found it gone could each
  // remove the lock the other just made.
  heldByChange(id, text = this.lockText(id)) {
    if (!/ change\n$/.test(text || '')) return '';
    const running = livePid(text);
    return running ? `draft ${id} is being changed by a person now (process ${running}): try again once that change ends`
      : `draft ${id} is held by a person's change that was cut before it ended: look at it with review show ${id}, then run review clear ${id} --by <name> and try again`;
  }

  // A post that failed after it may have reached Slack: the draft is marked until a person looked in its thread and
  // cleared it; the caller leaves the lock file in place (breaker R2-S1), and the mark names that lock.
  markPostUnclear(id, by, why) {
    return this.change(id, ['draft', 'approved'], (d) => {
      if (!Object.values(LABELS).includes(by)) throw new OutboxError(`a post is marked unclear by one of the outbox's own labels (${Object.values(LABELS).join(', ')}), not by a person's name`);
      d.postUnclear = why || 'unknown error';
      d.unclearHold = this.lockText(id);
      return { ...ours(by), action: 'post unclear', why: d.postUnclear };
    });
  }

  // The process that made the draft's lock file, while it runs: a lock with no mark is then a post in flight, not a failed
  // or cut one (code review r1 F3). null with no lock, no pid in it (a lock written by hand), or no such process.
  // shortcut: a cut run's pid the system has given to another process reads as running, so clear refuses until that
  // process ends; remove the lock file by hand then, once the thread is looked at.
  postingProcess(id) { return livePid(this.lockText(id)); }

  // A message's record, in the send log first; the caller writes the draft.
  mark(d, message, record) {
    const r = { ...record, at: new Date().toISOString() };
    this.log.append({ id: d.id, message, ...r });
    d.delivery = { ...d.delivery, [message]: r };
  }

  // Written by the post that holds the draft's lock (hold: what lockPost returned), before and after each call to Slack.
  // Before a call, the draft is read once more: going is the review code and the customer the post was allowed for.
  record(id, hold, message, entry, going) {
    if (this.lockText(id) !== hold.text) throw new OutboxError(`draft ${id} is not held by this post any more, so nothing more is sent`);
    const d = this.get(id);
    const was = this.delivery(d)[message];
    if (entry.state !== 'sending') this.mark(d, message, { ...was, ...entry });
    else {
      if (reviewCode(d, going.customer) !== going.code) throw new OutboxError(`draft ${id} changed while it was being posted, so nothing more is sent`);
      if (was && (was.state === 'sent' || uncertain(was))) throw new OutboxError(`the ${MESSAGES[message]} of draft ${id} is in Slack already, or may be`);
      this.mark(d, message, { attempt: (was ? was.attempt : 0) + 1, code: going.code, ...entry });
    }
    writePrivate(this.file(id), d);
  }

  // One person settles a hold (decision 28): the lock they judged is claimed by its own text, so of two people who judged
  // the same one only one goes on, and nobody removes a lock they did not judge: the claim is held while the lock is read
  // again, and a claim whose process is gone is passed over, never removed first.
  claim(id, held) {
    const name = `${this.lockFile(id)}.${crypto.createHash('sha256').update(held).digest('hex').slice(0, 16)}`;
    for (let n = 0; ;) {
      const file = `${name}.${n}`;
      try {
        createWhole(file, `pid ${process.pid}\n`);
        return () => fs.rmSync(file, { force: true });
      } catch (e) {
        if (e.code !== 'EEXIST') throw e;
        const text = readText(file);
        if (text === null) continue; // let go a moment ago: this same one is tried again
        const other = livePid(text);
        if (other) throw new OutboxError(`another person is clearing draft ${id} now (process ${other}): look at it again once that ends`);
        n += 1; // a dead claim stays where it is: no later lock has the text its name comes from
      }
    }
  }

  // A person's word on a draft whose post failed or was cut: apply(draft, person, held by a cut change or '', the lock they
  // judged or null) changes it, then the lock goes. Refused while the process of its lock runs, unless that post already ended and marked it unclear.
  settle(id, by, apply) {
    const person = who(by);
    const held = this.lockText(id);
    const d = this.get(id);
    if (!d) throw new OutboxError(`no draft with id ${String(id).slice(0, 40)}`);
    const ended = d.postUnclear && (d.unclearHold === undefined || d.unclearHold === held);
    const running = ended ? null : livePid(held);
    const changeHeld = this.heldByChange(id, held);
    if (running && changeHeld) throw new OutboxError(changeHeld);
    if (running) throw new OutboxError(`draft ${id} is being posted now by process ${running}: wait for that post to end; it marks the draft posted, or post unclear. If process ${running} is the Slack app and it logged this draft as held, stop the app first`);
    let free;
    try { free = held === null ? this.lock(id, ' change') : this.claim(id, held); } catch (e) { throw e.code === 'EEXIST' ? new OutboxError(movedOn(id)) : e; }
    try {
      if (held !== null && this.lockText(id) !== held) throw new OutboxError(movedOn(id));
      const settled = this.change(id, ['draft', 'approved', 'posted'], (x) => apply(x, person, changeHeld, held));
      if (held !== null) fs.rmSync(this.lockFile(id), { force: true });
      return settled;
    } finally { free(); }
  }

  // A person looked in the thread after a failed or cut post and the reply is not there: the mark and the lock file go, so
  // the draft can be posted again. A lock with no mark whose process still runs is a post in flight and stays. A reply the
  // records say was sent is never sent again: the draft is then recorded as posted, whatever its file said.
  // attempt: the one the person looked for, needed when the reply may be there.
  clearPost(id, by, { attempt } = {}) {
    who(by);
    this.requireWholeLog();
    const d = this.get(id);
    if (d && !d.postUnclear && this.lockText(id) === null) {
      const { reply, note } = this.delivery(d);
      if (!uncertain(reply) && !(reply && reply.state === 'sent' && d.status !== 'posted')) throw new OutboxError(`draft ${id} has no failed or cut post to clear${uncertain(note) ? `; for its IT note, look${inChannels(note)} and run ${settleWith(id, 'note', note)}` : ''}`);
    }
    return this.settle(id, by, (x, person, changeHeld, held) => {
      if (changeHeld) return { ...person, action: 'cleared the lock of a cut change' };
      this.adopt(x);
      if (held === null && !x.postUnclear && !uncertain(x.delivery.reply) && !(x.delivery.reply && x.delivery.reply.state === 'sent')) throw new OutboxError(movedOn(id));
      const looked = x.postUnclear || uncertain(x.delivery.reply);
      delete x.postUnclear;
      delete x.unclearHold;
      const { reply } = x.delivery;
      if (reply && reply.state === 'sent') { x.status = 'posted'; return { ...person, action: 'cleared, its reply was in the thread already' }; }
      if (uncertain(reply)) {
        requireLook(id, 'reply', reply, attempt);
        this.mark(x, 'reply', { ...reply, state: 'missing' });
      }
      return { ...person, action: looked ? 'cleared after a look in the thread' : 'cleared a cut post that had sent nothing' };
    });
  }

  // the draft takes over what the send log knows of its messages
  adopt(d) { d.delivery = Object.fromEntries(Object.entries(this.delivery(d)).filter(([, r]) => r)); }

  // A person looked in Slack for one message that may be there: found, with its ts or its link, it is never sent again;
  // missing, the next post sends it, and only it. attempt: the one they looked for. An IT note that is not out may also be
  // recorded as found when a person posted it by hand.
  reconcile(id, by, { message, result, ts, attempt, customer } = {}) {
    if (!Object.hasOwn(MESSAGES, String(message))) throw new OutboxError('say which message you looked for: --message reply or --message note');
    if (!['found', 'missing'].includes(result)) throw new OutboxError('say what you saw: --result found with --ts, the message\'s ts or its link, or --result missing');
    who(by);
    this.requireWholeLog();
    return this.settle(id, by, (x, person, changeHeld, held) => {
      if (changeHeld) throw new OutboxError(changeHeld);
      this.adopt(x);
      const r = x.delivery[message];
      const byHand = message === 'note' && result === 'found' && !uncertain(r) && noteLeft(x, x.delivery);
      if (!uncertain(r) && !byHand) throw new OutboxError(`there is nothing to look for: the ${MESSAGES[message]} of draft ${id} is ${shownState(r)}${uncertain(x.delivery.reply) ? `. Its reply may be in Slack: ${this.look(id)}` : held !== null || (x.delivery.reply && x.delivery.reply.state === 'sent' && x.status !== 'posted') ? `. To free the draft, run ${clearWith(id)}` : ''}`);
      if (!byHand) requireLook(id, message, r, attempt);
      if (result === 'found') {
        // a note posted by hand is in the channel of now or in the one it was meant for
        const asked = message === 'reply' ? x.channel : (customer || {}).itChannel;
        const known = channelsOf(r);
        const places = [...new Set([...(byHand || !known.length ? [asked] : []), ...known].filter(Boolean))];
        const open = Boolean(r && r.anywhere);
        const from = (/\/archives\/([A-Z0-9]+)\//.exec(String(ts || '')) || [])[1];
        // a link names its channel; an id alone names none, so none is recorded where more than one is possible
        const taken = places.includes(from) || (open && !((customer || {}).helpChannels || []).includes(from));
        const channel = from ? (taken ? from : null) : places.length === 1 && !open ? places[0] : undefined;
        const at = channel === null ? null : messageTs(ts, channel);
        if (!at) throw new OutboxError(`--ts takes the ts of the message you found, or its link in Slack${places.length ? `, in channel ${places.join(' or ')}${open ? ', or in another IT channel of this customer' : ''}` : ''}`);
        if (at === x.threadTs || at === x.messageTs || this.log.records().some((o) => o.ts === at)) throw new OutboxError(`message ${at} is the asker's own, or one already recorded as sent: it is not the ${MESSAGES[message]} of draft ${id}`);
        const { also, anywhere, channel: before, ...was } = r || {};
        this.mark(x, message, { attempt: 0, ...was, ...(channel ? { channel } : {}), state: 'sent', ts: at, found: true });
      } else this.mark(x, message, { ...r, state: 'missing' });
      if (message === 'reply') { delete x.postUnclear; delete x.unclearHold; }
      if (x.delivery.reply && x.delivery.reply.state === 'sent') x.status = 'posted';
      return { ...person, action: result === 'found' ? `found the ${MESSAGES[message]} in Slack` : `looked for the ${MESSAGES[message]} and it was not there` };
    });
  }

  // The drafts in the folder that can be read as their own; a copied file is refused where it is used.
  drafts() {
    let names = [];
    try { names = fs.readdirSync(this.dir); } catch { return []; }
    return names.filter((n) => n.endsWith('.json')).flatMap((n) => { try { return this.get(n.slice(0, -5)) || []; } catch { return []; } });
  }

  // The log exists once this version stored a draft here, and it holds every message the folder records. When it does not,
  // the folder was brought here or restored without its log, and what was posted since the backup is not known.
  requireWholeLog() {
    const missing = (what) => { throw new OutboxError(`the send log ${this.log.file} ${what}, so this folder was restored or moved without it and what was posted since is not known: run review restored --by <name>, then look in Slack for each draft it names`); };
    if (fs.existsSync(this.log.restoring)) throw new OutboxError('review restored was cut, or could not hold every open draft, so what was posted since the backup is not known yet: run review restored --by <name> again');
    // the drafts first: a post writes the log before its draft, so whatever these hold is in the log read after them
    const drafts = this.drafts();
    const known = new Set(this.log.records().map((r) => `${r.id} ${r.message} ${r.attempt}`));
    for (const d of drafts) {
      if (Number.isInteger(d.revision) && !this.log.exists()) missing('is not there');
      for (const [m, r] of Object.entries(d.delivery || {})) if (!known.has(`${d.id} ${m} ${r.attempt}`)) missing(`does not hold the ${MESSAGES[m]} of draft ${d.id}`);
    }
  }

  // The state folder came back from a backup: every draft that may have been posted since waits, message by message, until a
  // person looked in Slack (reconcile), whatever texts its old file has. An approval in the old file may have been taken back
  // since, by an edit or a reject, so it counts no more, unless the reply it was for is the one the log says was sent.
  // Returns what each waiting draft needs, the drafts found to be posted, and why a draft could not be held.
  restored(by, customers = []) {
    who(by);
    const known = new Set(this.log.records().map((r) => `${r.id} ${r.message} ${r.attempt}`));
    const wait = [];
    const posted = [];
    const failed = [];
    const drafts = this.list();
    fs.closeSync(fs.openSync(this.log.restoring, 'a', 0o600));
    for (const d of drafts) {
      for (const [m, r] of Object.entries(d.delivery || {})) if (!known.has(`${d.id} ${m} ${r.attempt}`)) this.log.append({ id: d.id, message: m, ...r });
      if (!['draft', 'approved'].includes(d.status) && !noteLeft(d, this.delivery(d))) continue;
      try {
        const held = this.settle(d.id, by, (x, person) => {
          this.adopt(x);
          delete x.postUnclear;
          delete x.unclearHold;
          // the note may have gone to the channel the config names now, or to one named before it was changed
          const configured = (customers.find((c) => c.id === x.customerId) || {}).itChannel;
          for (const [m, places] of [['reply', [x.channel]], ['note', [configured, ((x.approval && x.approval.to) || {}).itChannel, ...channelsOf(x.delivery.note)]]]) {
            const r = x.delivery[m];
            const [channel, ...also] = new Set(places.filter(Boolean));
            // The attempt is one no post can have had, the time in seconds, since with the log lost the count of the
            // posts is lost too: no look made before the restore settles it.
            if (!(r && r.state === 'sent')) this.mark(x, m, { attempt: Math.max((r ? r.attempt : 0) + 1, Math.floor(Date.now() / 1000)), state: 'unclear', ...(channel ? { channel } : {}), ...(also.length ? { also } : {}), ...(m === 'note' ? { anywhere: true } : {}), ...(r && r.auto ? { auto: true } : {}), why: 'the state folder was restored from a backup' });
          }
          const { reply } = x.delivery;
          if (reply.state === 'sent') x.status = 'posted';
          const used = reply.state === 'sent' && x.approval && x.approval.code === reply.code;
          if (!used && (x.approval || x.status === 'approved')) x.approval = { why: 'the state folder was restored from a backup after it was approved' };
          return { ...person, action: 'held after a restore' };
        });
        if (held.status === 'posted') posted.push(held);
        for (const m of Object.keys(MESSAGES)) if (uncertain(held.delivery[m])) wait.push(`the ${MESSAGES[m]}${inChannels(held.delivery[m])}${m === 'reply' ? `, thread ${d.threadTs}` : ''}: ${settleWith(d.id, m, held.delivery[m])}`);
      } catch (e) { failed.push(`${d.id}: ${e.message}`); }
    }
    // every open draft waits now, so an empty log says no more than is known
    if (!failed.length) { this.log.start(); fs.rmSync(this.log.restoring, { force: true }); }
    return { wait, posted, failed };
  }

  // The phase timings of a draft (batch 16), set once it is stored: the store phase is known only after the write. Not a
  // change a person made, so no history entry, no new revision, and any status; under the lock (decision 28), so it never
  // writes over a change made in that instant.
  setTimings(id, timings) {
    if (!this.get(id)) throw new OutboxError(`no draft with id ${String(id).slice(0, 40)}`);
    let unlock;
    try { unlock = this.lock(id, ' change'); } catch (e) { throw e.code === 'EEXIST' ? new OutboxError(`the timings of draft ${id} are not written: it is being changed or posted`) : e; }
    try {
      const d = this.get(id);
      d.timings = timings;
      writePrivate(this.file(id), d);
      return d;
    } finally { unlock(); }
  }

  // result: what postDraft returned. A draft no person approved is marked posted only after an auto post.
  markPosted(id, result = {}) {
    const auto = result.auto === true;
    return this.change(id, auto ? ['draft', 'approved'] : ['approved'], (d) => {
      d.status = 'posted';
      return { ...ours(auto ? LABELS.autoPost : LABELS.reviewPost), action: 'posted', result };
    });
  }

  // the IT note of a draft whose reply was posted before
  markNotePosted(id, result) {
    return this.change(id, ['posted'], () => ({ ...ours(LABELS.reviewPost), action: 'IT note posted', result }));
  }
}

module.exports = { Outbox, OutboxError, named, visible, typedName, shownBy };
