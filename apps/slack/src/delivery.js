'use strict';
// delivery.js: what became of each of a draft's two messages, the reply and the IT note (commercial package 1). Each has a
// record of its own: attempt (1 for the first), state, channel, at, and the ts Slack gave it or why it failed. The states:
//   sending  written before the call to Slack; with nothing after it, the run was cut and the message may be in Slack
//   sent     Slack took it, or a person found it there: it is never sent again
//   refused  Slack said no before posting it: it may be sent again
//   unclear  the call failed, and the message may be in Slack
//   missing  a person looked and it is not there: it may be sent again
// The records are kept twice: in the draft, and in the send log beside the state folder, which is written first and which a
// copy of the folder restored from a backup does not turn back; the later of the two counts. The log holds draft ids,
// Slack ids, review codes and times, never a message's text or a person's name.
// What no record on this computer can show: a post made after a backup that the log was restored with, or one made from
// another computer. A person runs review restored after any restore, and looks in Slack.

const fs = require('node:fs');
const path = require('node:path');

const MESSAGES = Object.freeze({ reply: 'reply', note: 'IT note' });
const RANK = Object.freeze({ sending: 0, unclear: 1, refused: 2, missing: 2, sent: 3 });

const sendLogFile = (stateDir) => `${path.resolve(stateDir)}.sends.jsonl`;

class SendLog {
  constructor(stateDir) { this.file = sendLogFile(stateDir); }

  exists() { return fs.existsSync(this.file); }

  // empty, when there is none yet
  start() { fs.closeSync(fs.openSync(this.file, 'a', 0o600)); }

  // Beside the log while review restored is at work: it stays when that run is cut or cannot hold every draft, and the folder
  // stays shut until a run ends well. The first record of any other run would otherwise make a log that looks whole.
  get restoring() { return `${this.file}.restoring`; }

  // Before the app starts: no draft is stored without the log, and a message whose draft is lost is not asked for again.
  requireWritable() {
    const at = this.exists() ? this.file : path.dirname(this.file);
    try { fs.accessSync(at, fs.constants.W_OK); } catch (e) {
      if (e.code !== 'ENOENT') throw new Error(`the send log beside the state folder cannot be written (${e.code}), and no draft is stored without it: let this user write to ${at}`);
    }
  }

  // every record, oldest first; a line that cannot be read is never taken as nothing sent
  records() {
    let text = '';
    try { text = fs.readFileSync(this.file, 'utf8'); } catch (e) { if (e.code !== 'ENOENT') throw e; }
    return text.split('\n').filter(Boolean).map((line, i) => {
      let r = null;
      try { r = JSON.parse(line); } catch { /* refused below */ }
      if (!r || typeof r.id !== 'string' || !Object.hasOwn(MESSAGES, r.message) || !Number.isInteger(r.attempt) || !Object.hasOwn(RANK, r.state)) throw new Error(`line ${i + 1} of the send log cannot be read, so nothing is posted: ${this.file}. If a write to it was cut, look in Slack for what was being posted, then take that line out`);
      return r;
    });
  }

  // on the disk before the call to Slack it speaks of, and on a line of its own whatever the last write left
  append(record) {
    const fd = fs.openSync(this.file, 'a+', 0o600);
    try {
      const { size } = fs.fstatSync(fd);
      const last = Buffer.alloc(1);
      if (size) fs.readSync(fd, last, 0, 1, size - 1);
      fs.writeSync(fd, `${size && last[0] !== 10 ? '\n' : ''}${JSON.stringify(record)}\n`);
      fs.fsyncSync(fd);
    } finally { fs.closeSync(fd); }
  }
}

const later = (a, b) => (!a || b.attempt > a.attempt || (b.attempt === a.attempt && RANK[b.state] >= RANK[a.state]) ? b : a);

// { reply, note }: the record that counts for each, or null for a message never tried. A draft marked unclear before
// messages had records of their own has an unclear reply.
function deliveryOf(draft, records) {
  const own = draft.delivery || {};
  const old = draft.postUnclear ? { attempt: 0, state: 'unclear', channel: draft.channel, why: String(draft.postUnclear) } : null;
  return Object.fromEntries(Object.keys(MESSAGES).map((m) => [m, records.filter((r) => r.id === draft.id && r.message === m).reduce(later, own[m] || (m === 'reply' ? old : null))]));
}

// it may be in Slack and nobody knows; a state this version does not know counts as that too
const uncertain = (r) => Boolean(r) && !['sent', 'refused', 'missing'].includes(r.state);

// The reply is out and the IT note is not: what a post of a posted draft still has to send. A draft posted before messages
// had records of their own is left as it is.
const noteLeft = (draft, delivery) => draft.status === 'posted' && Boolean(delivery.reply) && delivery.reply.state === 'sent'
  && String(draft.itNote || '').trim() !== '' && !(delivery.note && delivery.note.state === 'sent');

// The channels a message may be in: its record's, and after a restore the other ones known here; an IT note may then also be
// in one nothing here names (anywhere), as the config may have changed more than once since the backup.
const channelsOf = (r) => [r && r.channel, ...((r && r.also) || [])].filter(Boolean);
const ANYWHERE = 'any other IT channel this customer has had since the backup';
const inChannels = (r) => {
  const known = channelsOf(r);
  return `${known.length ? ` in channel ${known.join(' or ')}` : ''}${r && r.anywhere ? (known.length ? `, or ${ANYWHERE}` : ` in ${ANYWHERE}`) : ''}`;
};

// here: the channel the text around it has just named; another one the message went to is named too.
const shownState = (r, here = null) => {
  if (!r) return 'not sent';
  const where = r.also || r.anywhere || (here && r.channel && r.channel !== here) ? inChannels(r) : '';
  if (r.state === 'sent') return `sent${where}, message ${r.ts || 'with no ts'}${r.found ? ', found there by a person' : ''}`;
  if (r.state === 'refused') return `not sent, Slack refused it (${r.why})`;
  if (r.state === 'missing') return 'not sent, a person looked and it was not there';
  return `may be in Slack${where} from attempt ${r.attempt}${r.why ? ` (${r.why})` : ''}, a person looks there first`;
};

// What a person who looked in Slack runs for a message that may be there. Each names the attempt the look was about, so what
// a person saw before a later attempt frees nothing of that one.
const attemptOf = (r) => (uncertain(r) ? ` --attempt ${r.attempt}` : '');
const foundWith = (id, m, r) => `review reconcile ${id} --message ${m}${attemptOf(r)} --result found --ts <its ts or link> --by <name>`;
const settleWith = (id, m, r) => `${foundWith(id, m, r)}, or the same with --result missing and no --ts when it is not there`;
const clearWith = (id, r) => `review clear ${id} --by <name>${attemptOf(r)}`;

module.exports = { channelsOf, inChannels, foundWith, settleWith, clearWith, MESSAGES, SendLog, sendLogFile, deliveryOf, uncertain, noteLeft, shownState };
