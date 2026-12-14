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

const fs = require('node:fs');

const { loadConfig } = require('./config.js');
const { Outbox, visible, shownBy } = require('./outbox.js');
const { ThreadStore } = require('./threads.js');
const { postDraft, sentNothing, NO_RETRY } = require('./post.js');

const USAGE = [
  'Usage: node apps/slack/src/review.js <command> --config <file>',
  '  list [--status draft|approved|rejected|posted]',
  '  show <id>',
  '  edit <id> --by <name> [--reply <file>] [--note <file>]',
  '  approve <id> --by <name>',
  '  reject <id> --by <name>',
  '  post <id> [--fake-slack <url on this machine>]   (else SLACK_BOT_TOKEN from the environment)',
  '  clear <id> --by <name>   (after a failed post: only once you looked in the thread and the reply is not there)',
  '',
].join('\n');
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
const lines = (d) => [
  ...field('', `Draft ${d.id} (${d.status}), customer ${d.customerId}, channel ${d.channel}, thread ${d.threadTs}`),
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
    if (command === 'list') {
      for (const d of outbox.list({ status: opts.status })) {
        const head = `${first(d.id)}  ${first(d.status)}${d.postUnclear ? ', post unclear' : ''}  ${first(d.customerId)}  ${first(d.channel)}  ${d.problems.length} problem${d.problems.length === 1 ? '' : 's'}  `;
        // the reply's start fills the row to column 79 and no further (soft-wrap follow-up), so an 80-column terminal never
        // wraps it into a row of its own; a head too wide for one row (post unclear) goes on under the indent, the reply after
        out(`${cut(`${head}${first(d.askerReply, 80) || '(no reply)'}`).slice(0, cut(head).length).join('\n')}\n`);
      }
      return 0;
    }
    if (command === 'show') { out(lines(draft())); return 0; }
    if (command === 'edit') {
      const read = (file) => (file ? fs.readFileSync(file, 'utf8').replace(/\s+$/, '') : undefined);
      outbox.edit(draft().id, { askerReply: read(opts.reply), itNote: read(opts.note) }, opts.by);
      out(`edited ${id}; it is a draft again and needs an approval\n`);
      return 0;
    }
    if (command === 'approve') {
      const d = outbox.approve(draft().id, opts.by);
      out(`approved ${id} by ${opts.by.trim()}${d.problems.length ? `, with these problems shown: ${visible(d.problems.join('; '))}` : ''}\n`);
      return 0;
    }
    if (command === 'reject') { outbox.reject(draft().id, opts.by); out(`rejected ${id}\n`); return 0; }
    if (command === 'clear') { outbox.clearPost(draft().id, opts.by); out(`cleared ${id}; post it again only if its reply is not in the thread\n`); return 0; }
    if (command === 'post') {
      // the lock first, then the draft read under it, so a run that posted it a moment ago is seen (breaker N2)
      const unlock = outbox.lockPost(draft().id);
      let keep = false;
      try {
        const d = draft();
        const customer = config.customers.find((c) => c.id === d.customerId);
        if (!customer) throw new Error(`the config has no customer ${d.customerId}`);
        if (d.status !== 'approved') throw new Error(`not posted: the draft is ${d.status}, not approved`);
        let poster = deps.poster;
        if (!poster) {
          const make = deps.makeClient || ((token, options) => new (require('@slack/bolt').webApi.WebClient)(token, { ...options, retryConfig: NO_RETRY }));
          let client;
          if (opts['fake-slack']) {
            if (!LOOPBACK.test(opts['fake-slack'])) throw new Error('--fake-slack takes a URL on this machine (http://127.0.0.1:<port>/...)');
            client = make(undefined, { slackApiUrl: opts['fake-slack'] });
          } else if (env.SLACK_BOT_TOKEN) client = make(env.SLACK_BOT_TOKEN, {});
          else throw new Error('posting needs a Slack client: set SLACK_BOT_TOKEN in the environment, or name a fake Slack with --fake-slack <url>');
          poster = { postMessage: (m) => client.chat.postMessage(m) };
        }
        let result;
        try { result = await postDraft(d, poster, customer); } catch (e) {
          if (sentNothing(e)) throw e;
          // it may have reached Slack (a reset after Slack took the reply): the lock stays and the draft is marked (R2-S1)
          keep = true;
          outbox.markPostUnclear(d.id, 'a person (review post)', String((e && e.message) || e).slice(0, 160));
          err(`review: the post failed (${String((e && e.message) || e)}) and may have reached Slack, so the draft is held: look in thread ${d.threadTs} of ${d.channel}. If the reply is there, do not post it again. If it is not, run review clear ${id} --by <name>, then post again\n`);
          return 2;
        }
        // the reply is out: if the draft cannot be marked posted, the lock stays, so no run posts it again
        keep = true;
        outbox.markPosted(d.id, result);
        keep = false;
        new ThreadStore(config.stateDir).appendPosted(d.threadKey, { ts: result.reply.ts, text: d.askerReply });
        out(`posted ${id}: the reply in thread ${d.threadTs} of ${d.channel}${result.note ? `, the IT note in ${result.note.channel}` : ''}\n`);
        if (result.noteError) { err(`review: the IT note was not posted (${result.noteError}); post it by hand\n`); return 2; }
        return 0;
      } finally {
        if (!keep) unlock();
      }
    }
    err(USAGE);
    return 1;
  } catch (e) {
    err(`review: ${e.message}\n`);
    return 1;
  }
}

if (require.main === module) main().then((code) => { process.exitCode = code; });

module.exports = { main };
