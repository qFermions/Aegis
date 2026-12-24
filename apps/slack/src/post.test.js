'use strict';
require('../../../scripts/adapters/socket-tripwire.js');
// post.test.js: posting a draft (batch 15, apps/slack/DESIGN.md). Nothing is posted unless a person approved the draft,
// or the auto-post switch is on and the owner's charter allows it. Every poster here is a fake that records its calls.
// Run: node --test apps/slack/src/post.test.js

const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');

const { postDraft, PostRefused } = require('./post.js');
const { reviewCode } = require('./approval.js');
const { AutoPostRefused } = require('./charter.js');
const { fakePoster, charterRoot } = require('./fakes.js');

const made = [];
test.after(() => { for (const d of made) fs.rmSync(d, { recursive: true, force: true }); });
const root = (allowed, workspace) => { const d = charterRoot(allowed, workspace); made.push(d); return d; };

const CUSTOMER = { id: 'cust-a', teamId: 'T0AAAA1', helpChannels: ['C0HELPA'], itChannel: 'C0ITA' };
// a draft approved as it stands (commercial package 1: an approval holds the review code of what the person read)
const draft = (fields = {}) => {
  const d = { id: '20261120T000000000Z-0000abcd', customerId: 'cust-a', threadKey: 'T0AAAA1:C0HELPA:1700000000.000100', channel: 'C0HELPA', threadTs: '1700000000.000100', askerReply: 'Your mailbox is fine.', itNote: 'Mode: Fix card\n## Fix', problems: [], status: 'approved', ...fields };
  return { ...d, approval: { code: reviewCode(d, CUSTOMER) } };
};

// Wrong implementation it catches: a poster call made before the status check, or a status check that lets a draft,
// rejected or already posted draft through.
test('a draft that is not approved is never posted, and the poster is not called', async () => {
  for (const status of ['draft', 'rejected', 'posted']) {
    const poster = fakePoster();
    await assert.rejects(postDraft(draft({ status }), poster, CUSTOMER, { repoRoot: root(true) }), PostRefused, status);
    assert.equal(poster.calls.length, 0, status);
  }
});

// Wrong implementation it catches: the reply posted to the channel top level instead of the thread, or the internal IT note
// posted in the help channel where the asker reads it.
test('an approved draft: the reply goes in the thread, the IT note to the IT channel', async () => {
  const poster = fakePoster();
  const result = await postDraft(draft(), poster, CUSTOMER, { repoRoot: root(false) });
  assert.deepEqual(poster.calls[0], { channel: 'C0HELPA', thread_ts: '1700000000.000100', text: 'Your mailbox is fine.' });
  assert.equal(poster.calls[1].channel, 'C0ITA');
  assert.equal(poster.calls[1].thread_ts, undefined);
  assert.match(poster.calls[1].text, /Mode: Fix card/);
  assert.equal(poster.calls.length, 2);
  assert.equal(result.auto, false);
  assert.deepEqual(result.reply, { channel: 'C0HELPA', ts: poster.calls.ts[0] });
});

// Wrong implementation it catches: auto true taken as enough on its own (no charter read), a charter read that fails open,
// and an auto post of a draft whose reply failed its checks.
test('auto: refused with the charter false or missing, and for a draft with problems; allowed by a charter that allows it', async () => {
  for (const repoRoot of [root(false), root(undefined)]) {
    const poster = fakePoster();
    await assert.rejects(postDraft(draft({ status: 'draft' }), poster, CUSTOMER, { auto: true, repoRoot }), AutoPostRefused);
    assert.equal(poster.calls.length, 0);
  }
  const poster = fakePoster();
  await assert.rejects(postDraft(draft({ status: 'draft', problems: ['it has a list'] }), poster, CUSTOMER, { auto: true, repoRoot: root(true) }), /problems/);
  assert.equal(poster.calls.length, 0);
  const result = await postDraft(draft({ status: 'draft' }), poster, CUSTOMER, { auto: true, repoRoot: root(true) });
  assert.equal(result.auto, true);
  assert.equal(poster.calls.length, 2);
});

// Batch 16, task 26. Wrong implementation it catches: a post-time check that compares the charter's workspace with the
// wrong field (the customer id, a channel) or asks about no team, so the one workspace the owner named can never
// auto-post.
test('auto: a draft with no problems, of a customer whose team is the charter\'s workspace, is posted with no approval', async () => {
  const poster = fakePoster();
  const result = await postDraft(draft({ status: 'draft' }), poster, CUSTOMER, { auto: true, repoRoot: root(true, CUSTOMER.teamId) });
  assert.equal(result.auto, true);
  assert.deepEqual(poster.calls[0], { channel: 'C0HELPA', thread_ts: '1700000000.000100', text: 'Your mailbox is fine.' });
  assert.equal(poster.calls[1].channel, 'C0ITA');
  assert.equal(poster.calls.length, 2);
});

// Batch 16, task 26. Wrong implementation it catches: the scope checked only when the app starts and not at post time
// (the batch 15 postDraft), so a draft of a customer in another workspace, posted by a caller that skips the start check
// or after the charter changed, goes out with no person's approval.
test('auto: a draft of a customer in another team is refused at post time, and nothing is posted', async () => {
  const other = { id: 'cust-b', teamId: 'T0BBBB2', helpChannels: ['C0HELPB'], itChannel: 'C0ITB' };
  const poster = fakePoster();
  await assert.rejects(postDraft(draft({ status: 'draft', customerId: 'cust-b', channel: 'C0HELPB' }), poster, other, { auto: true, repoRoot: root(true, CUSTOMER.teamId) }), (e) => e instanceof AutoPostRefused && /workspace/.test(e.message));
  assert.equal(poster.calls.length, 0);
});

// Wrong implementation it catches: no tenant check at posting, so a draft of customer A is posted with customer B's client
// or into a channel that is not a help channel; and an empty reply posted.
test('refused: another customer, a channel that is not a help channel, an empty reply', async () => {
  const poster = fakePoster();
  const repoRoot = root(true);
  await assert.rejects(postDraft(draft({ customerId: 'cust-b' }), poster, CUSTOMER, { repoRoot }), /another customer/);
  await assert.rejects(postDraft(draft({ channel: 'C0OTHER' }), poster, CUSTOMER, { repoRoot }), /help channel/);
  await assert.rejects(postDraft(draft({ askerReply: '  ' }), poster, CUSTOMER, { repoRoot }), /no reply/);
  assert.equal(poster.calls.length, 0);
});

// Wrong implementation it catches: a failed IT note post that hides the reply already posted (the draft would stay approved
// and be posted twice), or a failed reply post reported as posted.
test('a failed IT note post keeps what was posted; a failed reply post throws', async () => {
  const noteFails = fakePoster({ failOn: 2 });
  const result = await postDraft(draft(), noteFails, CUSTOMER, { repoRoot: root(false) });
  assert.equal(result.reply.channel, 'C0HELPA');
  assert.match(result.noteError, /fake post failure/);
  const replyFails = fakePoster({ failOn: 1 });
  await assert.rejects(postDraft(draft(), replyFails, CUSTOMER, { repoRoot: root(false) }), /fake post failure/);
  assert.equal(replyFails.calls.length, 1);
});

// Wrong implementation it catches: text passed to Slack as written, so a broadcast mention or a link the model was talked
// into writing ("<!channel>", "<https://...|click here>") pings the whole help channel or hides a link behind other words.
test('the texts are posted as text: Slack\'s control characters are escaped', async () => {
  const poster = fakePoster();
  await postDraft(draft({ askerReply: 'Done <!channel> & <https://example.com|click here>', itNote: 'Settings > Printers' }), poster, CUSTOMER, { repoRoot: root(false) });
  assert.equal(poster.calls[0].text, 'Done &lt;!channel&gt; &amp; &lt;https://example.com|click here&gt;');
  assert.match(poster.calls[1].text, /in <#C0HELPA> \(draft [^)]+\):\n\nSettings &gt; Printers$/, 'only the note is escaped, not the app\'s own channel link');
});
