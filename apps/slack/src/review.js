#!/usr/bin/env node
'use strict';
// review.js: the person's side of the outbox (batch 15, apps/slack/DESIGN.md). A person reads each draft, edits it,
// approves or rejects it, and posts an approved one; every change goes into the draft's history with who and when.
// Posting needs an approved draft and a Slack client: the real one from SLACK_BOT_TOKEN in the environment, or a fake
// Slack on this machine with --fake-slack <url> (the token is never sent there). A post holds the draft's lock file from
// before it reads the draft until the draft is marked posted, so a second post of it at the same time is refused. A post
// that failed after it may have reached Slack keeps the lock and marks the draft; it is posted again only after a person
// looked in the thread and ran clear (breaker R2-S1). Exit codes: 0 done; 1 usage, a refusal or a missing draft; 2 the post
// failed, or the reply was posted and the IT note was not.
// Commercial package 1: an edit and an approval name what the person read by the review code in the first row of show, and
// the approval is held to it again at the post. What became of the reply and of the IT note is kept apart: a post of a
// posted draft sends only a note that is not in Slack, and one that may be there is settled first by a person who looked
// (reconcile). After the state folder came back from a backup, restored holds every open draft for a look in Slack.

const fs = require('node:fs');

const { loadConfig } = require('./config.js');
const { Outbox, visible, shownBy } = require('./outbox.js');
const { ThreadStore } = require('./threads.js');
const { postDraft, sentNothing, posterOf, NO_RETRY, TIMEOUT_MS } = require('./post.js');
const { revisionOf, destinationsOf, reviewCode } = require('./approval.js');
const { MESSAGES, deliveryOf, uncertain, noteLeft, shownState, foundWith, settleWith, clearWith } = require('./delivery.js');

const USAGE = [
  'Usage: node apps/slack/src/review.js <command> --config <file>',
  '  list [--status draft|approved|rejected|posted]',
  '  show <id>',
  '  edit <id> --by <name> --code <review code> [--reply <file>] [--note <file>]',
  '  approve <id> --by <name> --code <review code>   (the code is in the first row of show: it names what you read)',
  '  reject <id> --by <name>',
  '  post <id> [--fake-slack <url on this machine>]   (else SLACK_BOT_TOKEN from the environment)',
  '  clear <id> --by <name> [--attempt <n>]   (after a failed post: only once you looked in the thread and the reply is not there)',
  '  reconcile <id> --by <name> --message reply|note --attempt <n> --result found --ts <its ts or link> | --result missing',
  '                          (a message that may be in Slack: what you saw there; show names the attempt)',
  '  restored --by <name>    (the state folder came back from a backup: hold every open draft for a look in Slack)',
  '',
].join('\n');
const NOT_KNOWN = '[A reply was posted here. Its exact text is not known here: the draft it came from was restored from a backup or changed since.]';
const LOOPBACK = /^http:\/\/(?:127\.0\.0\.1|localhost|\[::1\])(?::\d+)?\//;

function parse(argv) {
  const opts = {};
  const words = [];
  for (let i = 0; i < argv.length; i += 1) {
    if (argv[i].startsWith('--')) {
      if (i + 1 >= argv.length) throw new Error(`${argv[i]} needs a value`);
      opts[argv[i].slice(2)] = argv[i + 1];
      i += 1;
    } else words.push(argv[i]);
  }
  return { command: words[0], id: words[1], opts };
}

// breaker r4 F: no line of a field starts a line of review show: its first line follows the code's own prefix, each later
// line is indented, and what a terminal would act on is written visibly (a lone carriage return among it)
const INDENT = '    ';
// breaker r4 W and the soft-wrap follow-up: every row show prints is cut before column 80 (a code point from U+00A0
// counted as two columns, a tab as eight), the rest under the indent, so an 80-column terminal never wraps a row and only
// the code's own text starts at column 0. A long IT note command is cut too: it is posted whole and shown whole on the page.
const cut = (line) => {
  const rows = [''];
  let width = 0;
  for (const c of line) {
    const w = c === '\t' ? 8 : c < '\u{A0}' ? 1 : 2;
    if (width + w > 79) { rows.push(INDENT); width = INDENT.length; }
    rows[rows.length - 1] += c;
    width += w;
  }
  return rows;
};
const field = (prefix, s) => String(s).split(/\r?\n/).flatMap((l, i) => cut((i ? INDENT : prefix) + visible(l)));
// The first row is always the code's own, so a review code written into a field is never taken for the draft's.
const goes = (d, customer, delivery) => {
  const to = destinationsOf(d, customer);
  if (to.why) return field(INDENT, `Goes nowhere as it is: ${to.why}`);
  return [
    ...field(INDENT, `Revision ${revisionOf(d)}, customer ${to.customer}, workspace ${to.workspace}`),
    ...field(INDENT, `The reply goes to channel ${to.channel}, thread ${to.thread}: ${shownState(delivery.reply, to.channel)}`),
    ...field(INDENT, `The IT note goes to channel ${to.itChannel}: ${shownState(delivery.note, to.itChannel)}`),
  ];
};
const lines = (d, customer, delivery) => [
  ...field('', `Draft ${d.id} (${d.status}), ${reviewCode(d, customer) ? `review code ${reviewCode(d, customer)}` : 'no review code'}`),
  ...goes(d, customer, delivery),
  '', 'Reply to the asker:', ...field(INDENT, d.askerReply || '(none)'),
  '', 'IT note:', ...field(INDENT, d.itNote || '(none)'),
  '', 'Lookups (the log this draft\'s claims are held to):', ...(d.lookups.length ? d.lookups.flatMap((e, i) => field('', `${i + 1}. ${e.kind} ${e.query}: ${e.ok ? 'ok' : 'failed'}: ${e.summary}`)) : ['none ran']),
  '', 'Problems:', ...(d.problems.length ? d.problems.flatMap((p) => field('- ', p)) : ['none']),
  '', 'History:', ...d.history.flatMap((h) => field('', `${h.at} ${shownBy(h)} ${h.action}${h.fields ? ` (${h.fields.join(', ')})` : ''}`)),
  '',
].join('\n');
// review list: each field cut at its first line break, then written visibly
const first = (s, n = Infinity) => visible([...String(s).split(/\r?\n/)[0]].slice(0, n).join(''));

async function main(argv = process.argv.slice(2), env = process.env, deps = {}) {
  const out = deps.out || ((s) => process.stdout.write(s));
  const err = deps.err || ((s) => process.stderr.write(s));
  try {
    const { command, id, opts } = parse(argv);
    if (!opts.config || !command) { err(USAGE); return 1; }
    const config = loadConfig(opts.config);
    const outbox = new Outbox(config.stateDir);
    const draft = () => {
      const d = outbox.get(id);
      if (!d) throw new Error(`no draft with id ${String(id).slice(0, 40)}`);
      return d;
    };
    const customerOf = (d) => config.customers.find((c) => c.id === d.customerId);
    // what the person says they read, against the draft and the config as they are now
    const read = (d) => ({ code: opts.code, customer: customerOf(d) });
    // The thread's record of a draft's reply, once it is in Slack: written after its post, and again after any later step, in
    // case a run was cut or a person found it there. Its text is this draft's only when the record names this revision.
    // false, with a line that says so, when it cannot be written: what was sent is told all the same.
    const recordReply = (d) => {
      const { reply } = d.delivery || {};
      if (d.status !== 'posted' || !reply || reply.state !== 'sent') return true;
      const same = Boolean(reply.code) && [(d.approval || {}).code, reviewCode(d, customerOf(d))].includes(reply.code);
      try {
        const threads = new ThreadStore(config.stateDir);
        if (!((threads.get(d.threadKey) || {}).messages || []).some((m) => m.kind === 'posted' && m.ts === reply.ts)) threads.appendPosted(d.threadKey, { ts: reply.ts, text: same ? d.askerReply : NOT_KNOWN, ...(reply.auto ? { user: 'auto-post' } : {}) });
        return true;
      } catch (e) {
        err(`review: the reply of ${d.id} is in Slack, but its thread record was not written (${visible(e.message)}): the next draft in that thread will not know of it\n`);
        return false;
      }
    };
    const replySent = (d) => Boolean(d.delivery && d.delivery.reply && d.delivery.reply.state === 'sent');
    if (command === 'list') {
      const records = outbox.log.records();
      for (const d of outbox.list({ status: opts.status })) {
        const sent = deliveryOf(d, records);
        const open = uncertain(sent.reply) ? ', post unclear' : noteLeft(d, sent) ? `, IT note ${uncertain(sent.note) ? 'unclear' : 'not sent'}` : '';
        const head = `${first(d.id)}  ${first(d.status)}${open}  ${first(d.customerId)}  ${first(d.channel)}  ${d.problems.length} problem${d.problems.length === 1 ? '' : 's'}  `;
        // the reply's start fills the row to column 79 and no further (soft-wrap follow-up), so an 80-column terminal never
        // wraps it into a row of its own; a head too wide for one row (post unclear) goes on under the indent, the reply after
        out(`${cut(`${head}${first(d.askerReply, 80) || '(no reply)'}`).slice(0, cut(head).length).join('\n')}\n`);
      }
      return 0;
    }
    if (command === 'show') { const d = draft(); out(lines(d, customerOf(d), outbox.delivery(d))); return 0; }
    if (command === 'edit') {
      const text = (file) => (file ? fs.readFileSync(file, 'utf8').replace(/\s+$/, '') : undefined);
      const d = draft();
      outbox.edit(d.id, { askerReply: text(opts.reply), itNote: text(opts.note) }, opts.by, read(d));
      out(`edited ${id}; it is a draft again and needs an approval\n`);
      return 0;
    }
    if (command === 'approve') {
      const shown = draft();
      const d = outbox.approve(shown.id, opts.by, read(shown));
      out(`approved ${id} by ${opts.by.trim()}${d.problems.length ? `, with these problems shown: ${visible(d.problems.join('; '))}` : ''}\n`);
      return 0;
    }
    if (command === 'reject') { const d = draft(); outbox.reject(d.id, opts.by, opts.code === undefined ? null : read(d)); out(`rejected ${id}\n`); return 0; }
    if (command === 'clear') {
      const d = outbox.clearPost(draft().id, opts.by, { attempt: opts.attempt || undefined });
      const kept = recordReply(d);
      out(d.status === 'posted' && !replySent(d) ? `cleared ${id}\n` : replySent(d) ? `cleared ${id}: its reply is in the thread already (message ${d.delivery.reply.ts}), so it is recorded as posted and never sent again\n` : `cleared ${id}; post it again only if its reply is not in the thread\n`);
      return kept ? 0 : 2;
    }
    if (command === 'reconcile') {
      const shown = draft();
      const d = outbox.reconcile(shown.id, opts.by, { message: opts.message, result: opts.result, ts: opts.ts, attempt: opts.attempt || undefined, customer: customerOf(shown) });
      const kept = recordReply(d);
      out(`${opts.result === 'found' ? `recorded: the ${MESSAGES[opts.message]} of ${id} is in Slack and is never sent again` : `recorded: the ${MESSAGES[opts.message]} of ${id} is not in Slack; review post ${id} sends it once an approval covers it`}\n`);
      return kept ? 0 : 2;
    }
    if (command === 'restored') {
      const { wait, posted, failed } = outbox.restored(opts.by, config.customers);
      const kept = posted.map(recordReply).every(Boolean);
      out(wait.length ? `look in Slack for each of these messages, then run its line with what you saw. What was approved before the restore is read and approved again:\n${wait.map((x) => `  ${x}\n`).join('')}` : failed.length ? '' : 'no open draft waits for a look\n');
      for (const f of failed) err(`review: not held, so nothing is posted until review restored is run again: ${visible(f)}\n`);
      return failed.length || !kept ? 2 : 0;
    }
    if (command === 'post') {
      // the lock first, then the draft read under it, so a run that posted it a moment ago is seen (breaker N2)
      const unlock = outbox.lockPost(draft().id);
      let keep = false;
      const heldAfter = (d, ts, note, e) => {
        err(`review: the reply of ${id} is in Slack, in thread ${d.threadTs} of ${d.channel} (message ${ts})${note}. The draft could not be marked (${visible(e.message)}), so it is held and nothing is sent again: once the outbox folder can be written, run ${clearWith(id)} to record what went out\n`);
        return 2;
      };
      try {
        const d = draft();
        const customer = customerOf(d);
        if (!customer) throw new Error(`the config has no customer ${d.customerId}`);
        outbox.requireWholeLog();
        const delivery = outbox.delivery(d);
        const onlyNote = noteLeft(d, delivery);
        if (d.status !== 'approved' && !onlyNote) throw new Error(`not posted: the draft is ${d.status}, not approved`);
        let poster = deps.poster;
        if (!poster) {
          const make = deps.makeClient || ((token, options) => new (require('@slack/bolt').webApi.WebClient)(token, { ...options, retryConfig: NO_RETRY, timeout: TIMEOUT_MS }));
          let client;
          if (opts['fake-slack']) {
            if (!LOOPBACK.test(opts['fake-slack'])) throw new Error('--fake-slack takes a URL on this machine (http://127.0.0.1:<port>/...)');
            client = make(undefined, { slackApiUrl: opts['fake-slack'] });
          } else if (env.SLACK_BOT_TOKEN) client = make(env.SLACK_BOT_TOKEN, {});
          else throw new Error('posting needs a Slack client: set SLACK_BOT_TOKEN in the environment, or name a fake Slack with --fake-slack <url>');
          poster = posterOf(client);
        }
        let result;
        try { result = await postDraft(d, poster, customer, { delivery, record: (m, entry, going) => outbox.record(d.id, unlock, m, entry, going) }); } catch (e) {
          if (sentNothing(e)) throw e;
          // it may have reached Slack (a reset after Slack took the reply): the lock stays and the draft is marked (R2-S1)
          keep = true;
          let unmarked = null;
          try { outbox.markPostUnclear(d.id, 'a person (review post)', String((e && e.message) || e).slice(0, 160)); } catch (m) { unmarked = m; }
          const { reply } = outbox.delivery(draft());
          // Slack answered and only the folder failed: the send log, written first, knows it
          if (reply && reply.state === 'sent' && !onlyNote) return heldAfter(d, reply.ts, '; its IT note was not sent, and review post sends it after that', unmarked || e);
          err(`review: the post failed (${visible(String((e && e.message) || e))}) and may have reached Slack, so the draft is held: look in thread ${d.threadTs} of ${d.channel}. If the reply is there, do not post it again: run ${foundWith(id, 'reply', reply)}, and review post ${id} then sends only the IT note. If it is not, run ${clearWith(id, reply)}, then post again${unmarked ? `. The draft could not be marked (${visible(unmarked.message)}), so run it once the outbox folder can be written` : ''}\n`);
          return 2;
        }
        // the reply is out: if the draft cannot be marked posted, the lock stays, so no run posts it again
        keep = true;
        try {
          if (!onlyNote) outbox.markPosted(d.id, result);
          else if (result.note) outbox.markNotePosted(d.id, result);
        } catch (e) {
          const note = result.note ? `; its IT note is in ${result.note.channel} (message ${result.note.ts})`
            : !result.noteError ? '' : result.noteState === 'unclear' ? `; its IT note may be there too (${visible(result.noteError)})`
              : `; its IT note is not in Slack (${visible(result.noteError)}), and review post sends it after that`;
          return heldAfter(d, result.reply.ts, note, e);
        }
        keep = false;
        const now = draft();
        const kept = recordReply(now);
        out(onlyNote ? (result.note ? `posted the IT note of ${id} in ${result.note.channel}; its reply was posted before and was not sent again\n` : '')
          : `posted ${id}: the reply in thread ${d.threadTs} of ${d.channel}${result.note ? `, the IT note in ${result.note.channel}` : ''}\n`);
        if (!result.noteError) return kept ? 0 : 2;
        const failed = visible(result.noteError);
        err(result.noteState === 'unclear'
          ? `review: the IT note may or may not be in ${customer.itChannel} (${failed}): look there, then run ${settleWith(id, 'note', outbox.delivery(now).note)}. Its reply is posted and is not sent again\n`
          : `review: ${result.noteState === 'refused' ? `Slack refused the IT note for ${customer.itChannel}` : 'the IT note was not posted'} (${failed}): once that is settled, run review post ${id} again; it sends only the note\n`);
        return 2;
      } finally {
        if (keep) outbox.postEnded(unlock); else unlock();
      }
    }
    err(USAGE);
    return 1;
  } catch (e) {
    err(`review: ${visible(e.message)}\n`);
    return 1;
  }
}

if (require.main === module) main().then((code) => { process.exitCode = code; });

module.exports = { main };
