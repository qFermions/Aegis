'use strict';
// outbox.js: the local outbox (batch 15, apps/slack/DESIGN.md). Every session's result is a draft here; nothing is posted
// from it unless a person approved it (or the auto-post switch is on, which the owner's charter must allow). One JSON
// file per draft under <state folder>/outbox, mode 0600. Every change is appended to the draft's history with who and when.
// Status: draft, then approved or rejected; approved, then posted. An edit takes an approval back, since the approval was
// given to the old text.

const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

const { writePrivate, readJson } = require('./threads.js');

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

class Outbox {
  constructor(stateDir) { this.dir = path.join(stateDir, 'outbox'); }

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

  add(draft) {
    const { status, history, id, ...fields } = draft; // a caller never sets these
    const d = { id: newId(), ...fields, askerReply: String(fields.askerReply || ''), itNote: String(fields.itNote || ''), lookups: fields.lookups || [], problems: fields.problems || [], status: 'draft', history: [{ at: new Date().toISOString(), ...ours(LABELS.drafted), action: 'drafted' }] };
    writePrivate(this.file(d.id), d);
    return d;
  }

  change(id, from, apply) {
    const d = this.get(id);
    if (!d) throw new OutboxError(`no draft with id ${String(id).slice(0, 40)}`);
    if (!from.includes(d.status)) throw new OutboxError(`draft ${id} is ${d.status}, not ${from.join(' or ')}`);
    const entry = apply(d);
    if (!(entry.kind === 'person' || (entry.kind === 'outbox' && Object.values(LABELS).includes(entry.by)))) throw new OutboxError('a history entry is made by a person, through who(), or by the outbox under one of its own labels');
    d.history.push({ at: new Date().toISOString(), ...entry });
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
      if (e.code === 'EEXIST') throw new OutboxError(this.heldByChange(id) || `draft ${id} is being posted, or a post of it failed or was cut and may have reached Slack: it is not changed until that post ends, or a person looked in its thread and ran review clear ${id} --by <name>`);
      throw e;
    }
    try { return this.change(id, from, apply); } finally { unlock(); }
  }

  edit(id, { askerReply, itNote } = {}, by) {
    const person = who(by);
    return this.personChange(id, ['draft', 'approved'], (d) => {
      const fields = [];
      if (typeof askerReply === 'string') { d.askerReply = askerReply; fields.push('askerReply'); }
      if (typeof itNote === 'string') { d.itNote = itNote; fields.push('itNote'); }
      if (!fields.length) throw new OutboxError('nothing to edit: give a new reply or a new note');
      d.status = 'draft';
      return { ...person, action: 'edited', fields };
    });
  }

  approve(id, by) {
    const person = who(by);
    return this.personChange(id, ['draft'], (d) => {
      if (d.askerReply.trim() === '') throw new OutboxError(`draft ${id} has no reply to the asker; edit one in before approving`);
      d.status = 'approved';
      return { ...person, action: 'approved' };
    });
  }

  reject(id, by) {
    const person = who(by);
    return this.personChange(id, ['draft', 'approved'], (d) => { d.status = 'rejected'; return { ...person, action: 'rejected' }; });
  }

  lockFile(id) { return path.join(this.dir, `${id}.posting`); }

  // One post or one person's change of a draft at a time: a lock file beside it, made only when none is there (O_EXCL, so
  // two processes cannot both make it), naming the process and, for a change, the word change. Returns the function that
  // removes it.
  lock(id, what = '') {
    const lock = this.lockFile(id);
    fs.writeFileSync(lock, `${new Date().toISOString()} pid ${process.pid}${what}\n`, { flag: 'wx', mode: 0o600 });
    return () => fs.rmSync(lock, { force: true });
  }

  lockPost(id) {
    try { return this.lock(id); } catch (e) {
      if (e.code === 'EEXIST') throw new OutboxError(this.heldByChange(id) || `draft ${id} is being posted by another run, or a post of it failed or was cut and may have reached Slack: look in its thread first; only if the reply is not there, run review clear ${id} --by <name> and post again`);
      throw e;
    }
  }

  // The refusal when a person's change holds the draft's lock, or '' when a post does (or the lock is gone). A change whose
  // process is gone was cut: its write is all or nothing, so the draft is as it was or as that change left it, and a
  // person frees it with review clear. Not taken over by the next change: two runs that both found it gone could each
  // remove the lock the other just made.
  heldByChange(id) {
    let text = '';
    try { text = fs.readFileSync(this.lockFile(id), 'utf8'); } catch { return ''; }
    if (!/ change\n$/.test(text)) return '';
    const running = this.postingProcess(id);
    return running ? `draft ${id} is being changed by a person now (process ${running}): try again once that change ends`
      : `draft ${id} is held by a person's change that was cut before it ended: look at it with review show ${id}, then run review clear ${id} --by <name> and try again`;
  }

  // A post that failed after it may have reached Slack: the draft is marked until a person looked in its thread and
  // cleared it; the caller leaves the lock file in place (breaker R2-S1).
  markPostUnclear(id, by, why) {
    return this.change(id, ['draft', 'approved'], (d) => {
      if (!Object.values(LABELS).includes(by)) throw new OutboxError(`a post is marked unclear by one of the outbox's own labels (${Object.values(LABELS).join(', ')}), not by a person's name`);
      d.postUnclear = why || 'unknown error';
      return { ...ours(by), action: 'post unclear', why: d.postUnclear };
    });
  }

  // The process that made the draft's lock file, while it runs: a lock with no mark is then a post in flight, not a failed
  // or cut one (code review r1 F3). null with no lock, no pid in it (a lock written by hand), or no such process.
  // shortcut: a cut run's pid the system has given to another process reads as running, so clear refuses until that
  // process ends; remove the lock file by hand then, once the thread is looked at.
  postingProcess(id) {
    let text;
    try { text = fs.readFileSync(this.lockFile(id), 'utf8'); } catch { return null; }
    const pid = Number((/\bpid (\d+)\b/.exec(text) || [])[1]);
    if (!pid) return null;
    try { process.kill(pid, 0); } catch (e) { if (e.code !== 'EPERM') return null; }
    return pid;
  }

  // A person looked in the thread after a failed or cut post and the reply is not there: the mark and the lock file go, so
  // the draft can be posted again. A lock with no mark whose process still runs is a post in flight and stays.
  clearPost(id, by) {
    const person = who(by);
    const d = this.get(id);
    if (d && !d.postUnclear && !fs.existsSync(this.lockFile(id))) throw new OutboxError(`draft ${id} has no failed or cut post to clear`);
    const running = d && !d.postUnclear ? this.postingProcess(id) : null;
    const changeHeld = this.heldByChange(id);
    if (running && changeHeld) throw new OutboxError(changeHeld);
    if (running) throw new OutboxError(`draft ${id} is being posted now by process ${running}: wait for that post to end; it marks the draft posted, or post unclear. If process ${running} is the Slack app and it logged this draft as held, stop the app first`);
    const cleared = this.change(id, ['draft', 'approved'], (x) => { delete x.postUnclear; return { ...person, action: changeHeld ? 'cleared the lock of a cut change' : 'cleared after a look in the thread' }; });
    fs.rmSync(this.lockFile(id), { force: true });
    return cleared;
  }

  // The phase timings of a draft (batch 16), set once it is stored: the store phase is known only after the write. Not a
  // change a person made, so no history entry, and any status.
  setTimings(id, timings) {
    const d = this.get(id);
    if (!d) throw new OutboxError(`no draft with id ${String(id).slice(0, 40)}`);
    d.timings = timings;
    writePrivate(this.file(id), d);
    return d;
  }

  // result: what postDraft returned. A draft no person approved is marked posted only after an auto post.
  markPosted(id, result = {}) {
    const auto = result.auto === true;
    return this.change(id, auto ? ['draft', 'approved'] : ['approved'], (d) => {
      d.status = 'posted';
      return { ...ours(auto ? LABELS.autoPost : LABELS.reviewPost), action: 'posted', result };
    });
  }
}

module.exports = { Outbox, OutboxError, named, visible, typedName, shownBy };
