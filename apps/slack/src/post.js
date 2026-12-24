'use strict';
// post.js: posts one draft (batch 15, apps/slack/DESIGN.md). The reply to the asker goes in the asker's thread and the IT
// note to the customer's IT channel. Refused, with nothing posted: a draft that is not approved, unless auto is true and
// the owner's charter allows auto-posting in this customer's workspace (its teamId) and the draft has no problems; a draft
// of another customer or for a channel that
// is not one of the customer's help channels; a draft with no reply. poster.postMessage({ channel, thread_ts, text }) is
// Slack's chat.postMessage (a fake in tests). Aegis advises; this posts text a person approved, and changes nothing else.
// Commercial package 1: also refused, with nothing sent, when the approval does not cover the texts and destinations as they
// are now, when the Slack client is another workspace's (poster.workspace() names its own), or when a message may already be
// in Slack. record(message, entry, going) is called before and after each call to Slack; a message whose record says sent is
// never sent again, so a second post of a draft whose note failed sends only the note.

const { REPO_ROOT } = require('../../../scripts/eval/judged/paths.js');
const { requireAutoPostAllowed, AutoPostRefused } = require('./charter.js');
const { reviewCode, approvalProblem, noteProblem } = require('./approval.js');
const { MESSAGES, uncertain, noteLeft, inChannels, settleWith, clearWith } = require('./delivery.js');

// Slack reads <...> as a mention, a channel or a link, and & as the start of an escape: the drafted texts go out as plain
// text, so "<!channel>" written into a reply shows as written and pings nobody (Slack's formatting rules: escape &, <, >).
const asText = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

class PostRefused extends Error {
  constructor(why) { super(`not posted: ${why}`); this.name = 'PostRefused'; }
}

const said = (e) => String((e && e.message) || e).slice(0, 160);

// What Slack answers ok: false with before it posts anything. Any other answer or failure counts as uncertain: Slack says of
// internal_error and fatal_error that part of the call may have worked.
const NOT_POSTED = new Set(['channel_not_found', 'not_in_channel', 'is_archived', 'msg_too_long', 'no_text', 'restricted_action', 'invalid_auth', 'not_authed', 'account_inactive', 'token_revoked', 'token_expired', 'missing_scope']);
const refusedBySlack = (e) => Boolean(e && e.code === 'slack_webapi_platform_error' && e.data && NOT_POSTED.has(e.data.error));

async function postDraft(draft, poster, customer, { auto = false, repoRoot = REPO_ROOT, delivery = {}, record = () => {} } = {}) {
  const refuse = (why) => { throw new PostRefused(why); };
  if (!draft || !customer || draft.customerId !== customer.id) refuse('the draft belongs to another customer');
  if (!customer.helpChannels.includes(draft.channel)) refuse(`channel ${draft.channel} is not a help channel of ${customer.id}`);
  if (draft.postUnclear) refuse('a post of it failed and may have reached Slack: a person looks in its thread and runs review clear first');
  for (const [m, r] of Object.entries(delivery)) {
    if (uncertain(r)) refuse(`its ${MESSAGES[m]} may already be in Slack${inChannels(r)}: a person looks there first, then runs ${settleWith(draft.id, m, r)}`);
  }
  const sent = (m) => Boolean(delivery[m]) && delivery[m].state === 'sent';
  // the file is older than the post it does not know of
  if (sent('reply') && draft.status !== 'posted') refuse(`its reply is in Slack already (message ${delivery.reply.ts}): run ${clearWith(draft.id)} to record it as posted; an IT note that is not out is then read and approved again`);
  const onlyNote = noteLeft(draft, delivery);
  const unapproved = !onlyNote && draft.status !== 'approved';
  if (unapproved) {
    if (auto !== true || draft.status !== 'draft') refuse(`the draft is ${draft.status}, not approved`);
    requireAutoPostAllowed(repoRoot, customer.teamId);
    if ((draft.problems || []).length) refuse('the draft has problems a person must read first');
  } else {
    const why = onlyNote ? noteProblem(draft, customer, delivery.reply) : approvalProblem(draft, customer);
    if (why) refuse(why);
  }
  if (!sent('reply') && String(draft.askerReply || '').trim() === '') refuse('the draft has no reply to the asker');

  let workspace;
  try { workspace = await poster.workspace(); } catch (e) { refuse(`the Slack client did not say which workspace it posts to (${said(e)})`); }
  if (workspace !== customer.teamId) refuse(`the Slack client posts to workspace ${workspace}, and the draft goes to ${customer.teamId}`);

  const going = { code: reviewCode(draft, customer), customer };
  const send = async (m, message) => {
    try { record(m, { state: 'sending', channel: message.channel }, going); } catch (e) { refuse(said(e)); }
    let answer;
    try { answer = await poster.postMessage(message); } catch (e) {
      // the record already says sending, which counts as uncertain, so a failed write here frees nothing
      try { record(m, { state: refusedBySlack(e) ? 'refused' : 'unclear', why: said(e) }); } catch { /* as above */ }
      throw e;
    }
    const ts = (answer && answer.ts) || null;
    record(m, { state: 'sent', ts });
    return { channel: message.channel, ts };
  };

  // a failed reply post throws: the caller asks sentNothing() whether it may be in the thread
  const reply = !sent('reply')
    ? await send('reply', { channel: draft.channel, thread_ts: draft.threadTs, text: asText(draft.askerReply) })
    : { channel: draft.channel, ts: delivery.reply.ts };
  const result = { auto: unapproved, reply };
  if (!sent('note') && String(draft.itNote || '').trim() !== '') {
    // the reply is out already, so a failed note is recorded beside it, never thrown away with it
    try {
      result.note = await send('note', { channel: customer.itChannel, text: `IT note for the help thread ${draft.threadTs} in <#${draft.channel}> (draft ${draft.id}):\n\n${asText(draft.itNote)}` });
    } catch (e) {
      result.noteError = said(e) || 'the IT note post failed';
      result.noteState = e instanceof PostRefused ? 'not sent' : refusedBySlack(e) ? 'refused' : 'unclear';
    }
  }
  return result;
}

// Whether a failed postDraft certainly sent nothing: its own refusals, made before any call to Slack, and Slack's plain ones.
// Any other failure may have reached Slack (a reset after Slack took the reply), so the caller keeps the draft's lock
// (breaker R2-S1).
const sentNothing = (e) => e instanceof PostRefused || e instanceof AutoPostRefused || refusedBySlack(e);

// The retry policy of every Slack client that posts: none. Slack's own (ten retries in about thirty minutes) would send a
// chat.postMessage again after a reset, when Slack may already have taken it.
const NO_RETRY = Object.freeze({ retries: 0 });
// A call Slack never answers ends after this long and counts as uncertain, so a post does not hold its draft for good.
const TIMEOUT_MS = 30000;
// what postDraft posts with, from a Slack Web API client
const posterOf = (client) => ({ postMessage: (m) => client.chat.postMessage(m), workspace: async () => (await client.auth.test()).team_id });

module.exports = { postDraft, PostRefused, sentNothing, posterOf, NO_RETRY, TIMEOUT_MS };
