'use strict';
// approval.js: what a person's approval covers (commercial package 1). The review code names exactly what review show and
// the review page show of a draft: its id and revision, both texts, and where each goes: the customer, the workspace, the
// help channel and thread, and the IT channel, the workspace and the IT channel as the config has them now. An approval
// keeps the code of what the person read. Approving compares it with the draft at that moment, and posting compares it
// again, so a text or a destination changed in between, in the draft's file or in the config, is refused.

const crypto = require('node:crypto');

const NAMES = { customer: 'customer', workspace: 'workspace', channel: 'help channel', thread: 'thread', itChannel: 'IT channel' };

// a draft written before revisions were counted has had one for each edit in its history
const revisionOf = (d) => (Number.isInteger(d.revision) ? d.revision : 1 + (d.history || []).filter((h) => h.action === 'edited').length);

// Where the two messages of a draft go, or { why } when the draft and the config do not agree on it.
function destinationsOf(draft, customer) {
  if (!customer || draft.customerId !== customer.id) return { why: `the config has no customer ${draft.customerId}` };
  if (!customer.helpChannels.includes(draft.channel)) return { why: `channel ${draft.channel} is not a help channel of ${customer.id}` };
  if (draft.threadKey !== `${customer.teamId}:${draft.channel}:${draft.threadTs}`) return { why: `its thread key ${draft.threadKey} does not name workspace ${customer.teamId}, channel ${draft.channel} and thread ${draft.threadTs}` };
  return { customer: customer.id, workspace: customer.teamId, channel: draft.channel, thread: draft.threadTs, itChannel: customer.itChannel };
}

// null when the draft has no destination it could go to
function reviewCode(draft, customer) {
  const to = destinationsOf(draft, customer);
  if (to.why) return null;
  const read = ['aegis-review-1', draft.id, revisionOf(draft), to.customer, to.workspace, to.channel, to.thread, to.itChannel, String(draft.askerReply || ''), String(draft.itNote || '')];
  return crypto.createHash('sha256').update(JSON.stringify(read)).digest('hex').slice(0, 16);
}

// '' when the draft's approval covers what would be sent now, else why it does not
function approvalProblem(draft, customer) {
  const again = `read it again (review show ${draft.id}) and approve what it says now`;
  const a = draft.approval;
  if (!a || !a.code) {
    const old = (draft.history || []).some((h) => h.action === 'approved');
    return `${(a && a.why) || (old ? 'it was approved before approvals named the exact texts and destinations' : 'no person approved it')}: ${again}`;
  }
  const to = destinationsOf(draft, customer);
  if (to.why) return `${to.why}: ${again}`;
  if (a.code === reviewCode(draft, customer)) return '';
  const moved = Object.keys(NAMES).filter((k) => a.to && a.to[k] !== to[k]).map((k) => `the ${NAMES[k]} was ${a.to[k]} at the approval and is ${to[k]} now`);
  return `${moved.join('; ') || 'its text changed after the approval'}: ${again}`;
}

// The same for an IT note left over after its reply. The reply in Slack must also be the revision this approval is for, since
// the draft's file may be older than that post, unless a person read and approved the note after the reply went out.
function noteProblem(draft, customer, reply) {
  const why = approvalProblem(draft, customer);
  if (why || !reply.code || reply.code === draft.approval.code || draft.approval.at >= reply.at) return why;
  return `the reply in Slack is another revision than the one this approval names: read it again (review show ${draft.id}) and approve what its IT note says now`;
}

module.exports = { noteProblem, revisionOf, destinationsOf, reviewCode, approvalProblem };
