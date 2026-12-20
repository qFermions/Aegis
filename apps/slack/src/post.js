'use strict';
// post.js: posts one draft (batch 15, apps/slack/DESIGN.md). The reply to the asker goes in the asker's thread and the IT
// note to the customer's IT channel. Refused, with nothing posted: a draft that is not approved, unless auto is true and
// the owner's charter allows auto-posting in this customer's workspace (its teamId) and the draft has no problems; a draft
// of another customer or for a channel that
// is not one of the customer's help channels; a draft with no reply. poster.postMessage({ channel, thread_ts, text }) is
// Slack's chat.postMessage (a fake in tests). Aegis advises; this posts text a person approved, and changes nothing else.

const { REPO_ROOT } = require('../../../scripts/eval/judged/paths.js');
const { requireAutoPostAllowed, AutoPostRefused } = require('./charter.js');

// Slack reads <...> as a mention, a channel or a link, and & as the start of an escape: the drafted texts go out as plain
// text, so "<!channel>" written into a reply shows as written and pings nobody (Slack's formatting rules: escape &, <, >).
const asText = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

class PostRefused extends Error {
  constructor(why) { super(`not posted: ${why}`); this.name = 'PostRefused'; }
}

async function postDraft(draft, poster, customer, { auto = false, repoRoot = REPO_ROOT } = {}) {
  const refuse = (why) => { throw new PostRefused(why); };
  if (!draft || !customer || draft.customerId !== customer.id) refuse('the draft belongs to another customer');
  if (!customer.helpChannels.includes(draft.channel)) refuse(`channel ${draft.channel} is not a help channel of ${customer.id}`);
  if (draft.postUnclear) refuse('a post of it failed and may have reached Slack: a person looks in its thread and runs review clear first');
  const unapproved = draft.status !== 'approved';
  if (unapproved) {
    if (auto !== true || draft.status !== 'draft') refuse(`the draft is ${draft.status}, not approved`);
    requireAutoPostAllowed(repoRoot, customer.teamId);
    if ((draft.problems || []).length) refuse('the draft has problems a person must read first');
  }
  if (String(draft.askerReply || '').trim() === '') refuse('the draft has no reply to the asker');

  // a failed reply post throws: nothing was posted
  const reply = await poster.postMessage({ channel: draft.channel, thread_ts: draft.threadTs, text: asText(draft.askerReply) });
  const result = { auto: unapproved, reply: { channel: draft.channel, ts: (reply && reply.ts) || null } };
  if (String(draft.itNote || '').trim() !== '') {
    // the reply is out already, so a failed note is recorded beside it, never thrown away with it
    try {
      const note = await poster.postMessage({ channel: customer.itChannel, text: `IT note for the help thread ${draft.threadTs} in <#${draft.channel}> (draft ${draft.id}):\n\n${asText(draft.itNote)}` });
      result.note = { channel: customer.itChannel, ts: (note && note.ts) || null };
    } catch (e) {
      result.noteError = e && e.message ? e.message : 'the IT note post failed';
    }
  }
  return result;
}

// Whether a failed postDraft certainly sent nothing: only its own refusals, made before any call to Slack. Any other failure
// may have reached Slack (a reset after Slack took the reply), so the caller keeps the draft's lock (breaker R2-S1).
const sentNothing = (e) => e instanceof PostRefused || e instanceof AutoPostRefused;

// The retry policy of every Slack client that posts: none. Slack's own (ten retries in about thirty minutes) would send a
// chat.postMessage again after a reset, when Slack may already have taken it.
const NO_RETRY = Object.freeze({ retries: 0 });

module.exports = { postDraft, PostRefused, sentNothing, NO_RETRY };
