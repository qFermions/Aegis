'use strict';
// app.js: the Slack front door's Bolt app (batch 15, apps/slack/DESIGN.md).
//
// A message in a configured help channel (top level) starts a thread record; a reply in that thread continues it. The
// customer is the one whose team id the event's envelope carries, the only tenant guard. Nothing at all happens (no lookup,
// no session, no file) for a team no customer has, a channel that is not that customer's help channel, a bot message, an
// edit or any other subtype (a file share is a message, and a thread reply also sent to the channel is a reply), a reply
// in a thread this app never started, an event seen before, or an empty message. A reply by someone other than the person who started the thread is kept in the thread
// record as data and starts nothing else.
// For each new message: protect() on its text and on every file name (a credential stops the turn, nothing is stored or
// sent; emails and phone numbers become placeholders), the thread record, the lookups keyed by the envelope (team and user id), guide excerpts, the images
// fetched into a folder of this customer's own, one sealed session (session.js), and a draft in the outbox. Nothing is
// posted unless config.autoPost is on, which createApp refuses before anything else unless the owner's charter allows it
// in the workspace of every configured customer; even then a post goes through postDraft, which checks the charter again
// for that customer's team and never posts a draft with problems.

const fs = require('node:fs');
const path = require('node:path');
const { App } = require('@slack/bolt');

const { REPO_ROOT } = require('../../../scripts/eval/judged/paths.js');
const backends = require('../../../scripts/eval/judged/backends.js');
const { protect } = require('../../../scripts/ask-aegis.js');
const { makeTempDir } = require('../../../scripts/temp-dir.js');
const { customerForTeam } = require('./config.js');
const { requireAutoPostForCustomers } = require('./charter.js');
const { threadKey, ThreadStore } = require('./threads.js');
const { Outbox } = require('./outbox.js');
const { runTurn, clearLeftTurns } = require('./session.js');
const { postDraft, PostRefused, sentNothing, posterOf, NO_RETRY } = require('./post.js');
const { reviewCode } = require('./approval.js');
const { slackFiles } = require('./attachments.js');
const { NO_LOOKUPS, wordsToFind, contentWords, searchGuides, handoff } = require('./guides-only.js');

const NOT_STORED = '[a message that held a value Aegis never keeps; it was not stored]';
const why = (e) => (e && e.message ? e.message.slice(0, 160) : 'error');
// The IT note's first line, the app's own and never the model's (batch 16): when the lookups ran, by the app's clock, and
// against which company's directory and devices.
const where = (customer) => (customer.company ? `${customer.company.label} (simulated: demo company, fake directory and MDM)` : 'this customer\'s configured directory and devices');
const lookupLine = (customer, at, ran) => (customer.guidesOnly ? NO_LOOKUPS : `Lookups ${ran ? 'ran' : 'did not run'} ${new Date(at).toISOString()} against ${where(customer)}.`);
// A draft's phase timings (batch 16), in its record only: seconds from the message to the lookups done, from there to the
// session's answer, the draft checks, and the store (from the last phase that ran); null for a phase that did not run.
const span = (a, b) => (a == null || b == null ? null : (b - a) / 1000);
function timingsOf({ received, lookupsAt = null, lookupsDone = null, answered = null, checked = null, stored }) {
  const last = [checked, answered, lookupsDone, received].find((t) => t != null);
  return {
    receivedAt: new Date(received).toISOString(),
    lookupsRanAt: lookupsAt == null ? null : new Date(lookupsAt).toISOString(),
    seconds: { messageToLookups: span(received, lookupsDone), lookupsToAnswer: span(lookupsDone, answered), checks: span(answered, checked), store: span(last, stored), total: span(received, stored) },
  };
}
// a person's message: no subtype, a file share, or a thread reply posted with "Also send to channel" (code review r1 F2)
const PERSON = new Set([undefined, 'file_share', 'thread_broadcast']);

// deps: Bolt's auth (token, or authorize), clientOptions (Bolt's Web API client: the e2e points it at a fake Slack),
// logger, poster (Slack's chat.postMessage, else the event's client), the adapters (runLookups, guidesFor, fetchImages,
// lookupDeps), fetch (the image download's, else the global one), attachmentsRoot, session (runTurn's deps), and now (the
// clock, in ms, of the IT note's first line and the draft's phase timings).
function createApp({ config, repoRoot = REPO_ROOT, receiver, deps = {} }) {
  const now = deps.now || Date.now;
  // the switch first: no App, receiver or folder exists when it refuses
  if (config.autoPost) requireAutoPostForCustomers(repoRoot, config.customers);
  const adapter = (name, file) => deps[name] || require(file)[name];
  const runLookups = adapter('runLookups', './lookups.js');
  const guidesFor = adapter('guidesFor', './guides.js');
  const fetchImages = adapter('fetchImages', './attachments.js');
  const outbox = new Outbox(config.stateDir);
  outbox.log.requireWritable();
  const threads = new ThreadStore(config.stateDir);
  const stayed = clearLeftTurns(config.stateDir);
  // one root for every turn's images, made now, so every session denies the other customers' folders under it
  const attachmentsRoot = deps.attachmentsRoot || makeTempDir('aegis-slack-attachments-');
  // every client Bolt builds from these options posts with no retry, whatever the caller's options say
  const app = new App({ receiver, logger: deps.logger, clientOptions: { ...deps.clientOptions, retryConfig: NO_RETRY }, ...(deps.token ? { token: deps.token } : { authorize: deps.authorize }) });

  if (stayed) app.logger.warn(`${stayed} turn folder${stayed > 1 ? 's' : ''} of an earlier run, with askers' words in ${stayed > 1 ? 'them' : 'it'}, could not be removed: look in the turns folder of the state folder and remove ${stayed > 1 ? 'them' : 'it'} by hand`);

  app.event('message', async ({ event, body, client, context, logger }) => {
    const received = now();
    // the timings are a record of the turn: a failure to write them is logged and stops nothing
    const timed = (id, marks) => {
      try { outbox.setTimings(id, timingsOf({ received, ...marks, stored: now() })); } catch (e) { logger.warn(`the timings of draft ${id} were not written (${why(e)})`); }
    };
    if (!event || event.bot_id || !PERSON.has(event.subtype) || typeof event.user !== 'string') return;
    const teamId = body && body.team_id;
    const customer = customerForTeam(config, teamId);
    if (!customer || !customer.helpChannels.includes(event.channel)) return;
    // a broadcast is a reply: @slack/types marks its thread_ts optional and its root's required; with neither it is dropped
    const broadcast = event.subtype === 'thread_broadcast';
    const threadTs = typeof event.thread_ts === 'string' ? event.thread_ts : (broadcast && event.root ? event.root.thread_ts : undefined);
    const reply = typeof threadTs === 'string' && threadTs !== event.ts;
    if (broadcast && !reply) return;
    let key;
    try { key = threadKey({ teamId, channel: event.channel, threadTs: reply ? threadTs : event.ts }); } catch { return; }
    const thread = threads.get(key);
    if (reply && !thread) return;
    if (thread && thread.messages.some((m) => m.kind === 'asker' && m.ts === event.ts)) return;
    const files = Array.isArray(event.files) ? event.files : [];
    const text = String(event.text || '').trim();
    if (!text && !files.length) return;

    // a reply by anyone but the person who started the thread is kept as data and starts nothing: no lookup keyed to them,
    // no session for a message that asked nothing of Aegis
    const starter = thread && thread.messages.find((m) => m.kind === 'asker');
    if (starter && starter.user && starter.user !== event.user) {
      const kept = protect(text);
      threads.appendAsker(key, { ts: event.ts, user: event.user, text: kept.blocked ? NOT_STORED : kept.text });
      return;
    }
    const base = { customerId: customer.id, threadKey: key, channel: event.channel, threadTs: reply ? threadTs : event.ts, messageTs: event.ts };
    // every file name is read as the message is (breaker W3): a credential in one takes the credential path, and otherwise
    // only the protected name is used (the prompt, the saved file's name, the problems, the outbox)
    const safe = protect(text);
    const names = files.map((f) => protect(f && typeof f.name === 'string' ? f.name : ''));
    const blocked = [...new Set([...(safe.blocked || []), ...names.flatMap((n) => n.blocked || [])])];
    if (blocked.length) {
      threads.appendAsker(key, { ts: event.ts, user: event.user, text: NOT_STORED });
      const held = outbox.add({ ...base, askerReply: '', itNote: `${lookupLine(customer, now(), false)}\nThe new message, or the name of a file attached to it, held a value Aegis never keeps (${blocked.join('; ')}). It was not stored and no session was run. Ask the person to delete it from Slack and to ask again without it.`, lookups: [], problems: [`no session: the message or an attached file's name held a value Aegis never keeps (${blocked.join('; ')})`] });
      timed(held.id, {});
      return;
    }
    const shown = files.map((f, i) => (f && typeof f === 'object' && typeof f.name === 'string' ? { ...f, name: names[i].text } : f));
    threads.appendAsker(key, { ts: event.ts, user: event.user, text: safe.text });

    const problems = [];
    const attempt = async (what, fn, fallback) => {
      try { return await fn(); } catch (e) { problems.push(`${what} failed (${why(e)})`); return fallback; }
    };
    // a company folder's customer reads only its own fake directory and MDM, whatever the app's deps say (batch 16)
    const lookupDeps = customer.company ? customer.company.lookupDeps : (deps.lookupDeps || {});
    // a guides-only customer (guides-only.js): no lookup is called at all, so none has a time
    const only = customer.guidesOnly === true;
    const none = { log: [], identity: null, devices: [] };
    const lookupsAt = only ? null : now();
    const lookups = only ? none : await attempt('the lookups', () => runLookups({ customer, slackUserId: event.user }, lookupDeps), none);
    const lookupsDone = only ? null : now();
    const own = only ? contentWords(safe.text) : [];
    const before = only ? contentWords((thread ? thread.messages : []).filter((m) => m.kind === 'asker' && m.user === event.user && m.text !== NOT_STORED).map((m) => m.text).join('\n')) : [];
    const find = (words) => guidesFor(customer).find(words, { max: 3 });
    // guides.js gives an empty list for a folder that is gone; here that is a failed search, never "found nothing"
    const search = await attempt('the guide search', () => { if (!only) return { guides: find(wordsToFind(safe.text)) }; fs.readdirSync(customer.guidesDir); return searchGuides(find, own, before, safe.text); }, null);
    const guides = (search && search.guides) || [];
    for (const u of guides.unread || []) problems.push(`a guide page was not read: ${u.path} (${u.why})`);
    for (const p of guides.planted || []) problems.push(`a guide line was left out, as it reads as a planted instruction to ${p.what}: ${p.path}${p.heading ? `, under "${p.heading}"` : ''}, line ${p.lines.slice(0, 5).join(', ')}${p.lines.length > 5 ? ` and ${p.lines.length - 5} more` : ''}; check the page`);
    if (only && !(search && search.covered)) {
      const { problems: noSession, ...text } = handoff({ message: safe.text, files: names.map((n) => n.text).filter(Boolean), topic: search ? search.topic : own, guides: search && guides });
      const held = outbox.add({ ...base, askerReply: text.askerReply, itNote: `${lookupLine(customer)}\n${text.itNote}`, lookups: [], problems: [...problems, ...noSession] });
      timed(held.id, {});
      return;
    }
    let turnDir = null;
    const attachments = files.length ? await attempt('the attachments', () => {
      const own = path.join(attachmentsRoot, customer.id);
      fs.mkdirSync(own, { recursive: true, mode: 0o700 });
      turnDir = fs.mkdtempSync(path.join(own, 'turn-'));
      return fetchImages(shown, slackFiles({ token: context.botToken, apiUrl: client.slackApiUrl, fetch: deps.fetch }), turnDir);
    }, []) : [];
    for (const s of attachments.skipped || []) problems.push(`an attached file was not read: ${s.name} (${s.reason})`);

    let draft;
    try {
      const result = await attempt('the turn', () => runTurn({ config, customer, thread, message: safe.text, lookups, guides, attachments, attachmentsRoot }, { now, ...(deps.session || {}) }), null);
      const turn = result || { askerReply: '', itNote: 'The turn failed before a session answered; read the thread and answer it by hand.', problems: [], costUsd: null, toolCalls: [] };
      draft = outbox.add({ ...base, askerReply: turn.askerReply, itNote: `${lookupLine(customer, lookupsAt, true)}\n${turn.itNote}`, lookups: lookups.log || [], problems: [...problems, ...turn.problems], deskAnswer: turn.deskAnswer || null, checks: turn.checks || null, sendBack: turn.sendBack || null, sessionSeconds: turn.sessionSeconds || null, costUsd: turn.costUsd, toolCalls: turn.toolCalls.map(backends.toolCallRecord), laterCalls: (turn.laterCalls || []).map(backends.toolCallRecord) });
      timed(draft.id, { lookupsAt, lookupsDone, ...(turn.marks || {}) });
    } finally {
      if (turnDir) fs.rmSync(turnDir, { recursive: true, force: true });
    }

    if (!config.autoPost) return;
    // review post's lock (breaker R2-S2): a failure that may have reached Slack keeps it and marks the draft, as there; the
    // thread records the reply with user 'auto-post', which session.js never labels a person's
    let unlock = () => {};
    let keep = false;
    try {
      unlock = outbox.lockPost(draft.id);
      outbox.requireWholeLog();
      const poster = deps.poster || posterOf(client);
      let posted;
      try {
        // read again under the lock: a draft a person changed, approved or rejected since is theirs (commercial package 1)
        const now = outbox.get(draft.id);
        if (now.status !== 'draft' || reviewCode(now, customer) !== reviewCode(draft, customer)) throw new PostRefused('a person changed it first');
        posted = await postDraft(now, poster, customer, { auto: true, repoRoot, delivery: outbox.delivery(now), record: (m, entry, going) => outbox.record(now.id, unlock, m, { ...entry, auto: true }, going) });
      } catch (e) {
        if (!sentNothing(e)) { keep = true; outbox.markPostUnclear(draft.id, 'auto-post (owner charter)', why(e)); }
        throw e;
      }
      keep = true;
      outbox.markPosted(draft.id, posted);
      keep = false;
      // the reply is out and the note is not (code review r1 F4): a person posts it, as review post tells one to
      if (posted.noteError) logger.warn(`draft ${draft.id} was auto-posted but its IT note was not (${posted.noteError}): look in ${customer.itChannel}, then settle it with review post or review reconcile`);
      // posted and marked: a failed thread record is only that, never "not auto-posted" (code review r1 F8)
      try { threads.appendPosted(key, { ts: posted.reply.ts, user: 'auto-post', text: draft.askerReply }); } catch (e) {
        logger.warn(`draft ${draft.id} was auto-posted and marked posted, but its thread record was not written (${why(e)}): the next turn in thread ${draft.threadTs} of ${draft.channel} will not see this reply`);
      }
    } catch (e) {
      if (keep) logger.warn(`draft ${draft.id} may have been auto-posted (${why(e)}): look in thread ${draft.threadTs} of ${draft.channel}; it is held until a person runs review clear`);
      else logger.warn(`draft ${draft.id} was not auto-posted: ${why(e)}; it waits in the outbox for a person`);
    } finally {
      if (!keep) unlock();
    }
  });
  return app;
}

module.exports = { createApp };
