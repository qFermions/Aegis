'use strict';
require('../../../scripts/adapters/socket-tripwire.js');
// review.test.js: the person's side of the outbox (batch 15, apps/slack/DESIGN.md): list, show, edit, approve, reject and
// post a draft. Run in process through main(argv, env, deps) with a fake poster or a recording client maker.
// Run: node --test apps/slack/src/review.test.js

const assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');

const review = require('./review.js');
const { Outbox } = require('./outbox.js');
const { ThreadStore } = require('./threads.js');
const { reviewCode } = require('./approval.js');
const { fakePoster, withAttempt } = require('./fakes.js');

const made = [];
test.after(() => { for (const d of made) fs.rmSync(d, { recursive: true, force: true }); });

// A config file with one placeholder customer, its state folder holding one draft, and a run() that captures the output.
function world() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'aegis-slack-review-'));
  made.push(root);
  for (const d of ['state', 'guides-a']) fs.mkdirSync(path.join(root, d));
  const config = { stateDir: path.join(root, 'state'), customers: [{ id: 'cust-a', teamId: 'T0AAAA1', helpChannels: ['C0HELPA'], itChannel: 'C0ITA', guidesDir: path.join(root, 'guides-a'), directory: { kind: 'fake', file: 'x' } }] };
  const file = path.join(root, 'config.json');
  fs.writeFileSync(file, JSON.stringify(config));
  const outbox = new Outbox(config.stateDir);
  const codeNow = (id) => { try { return reviewCode(outbox.get(id), config.customers[0]) || 'none'; } catch { return 'none'; } };
  const draft = outbox.add({ customerId: 'cust-a', threadKey: 'T0AAAA1:C0HELPA:1700000000.000100', channel: 'C0HELPA', threadTs: '1700000000.000100', askerReply: 'Your printer is not broken.', itNote: 'Mode: Fix card', lookups: [{ kind: 'directory', query: 'U0ASKER', ok: true, summary: 'account found' }], problems: ['reply: it has a list'] });
  const run = async (given, env = {}, deps = {}) => {
    const out = [];
    const err = [];
    // commercial package 1: an edit and an approval name the review code of what was read, here the draft as it is now
    const read = ['edit', 'approve'].includes(given[0]) && !given.includes('--code');
    const args = withAttempt(outbox, read ? [...given, '--code', codeNow(given[1])] : given);
    const code = await review.main([...args, '--config', file], env, { out: (s) => out.push(s), err: (s) => err.push(s), ...deps });
    return { code, out: out.join(''), err: err.join('') };
  };
  return { root, file, outbox, threads: new ThreadStore(config.stateDir), draft, run };
}

// Wrong implementation it catches: show that leaves out the lookup log or the problems, so a person approves a draft
// without seeing what its claims were held to or what its checks found.
test('list and show: the draft with its reply, note, lookup log, problems and history', async () => {
  const w = world();
  const list = await w.run(['list']);
  assert.equal(list.code, 0);
  assert.match(list.out, new RegExp(`${w.draft.id}\\s+draft\\s+cust-a`));
  assert.match(list.out, /1 problem/);
  const show = await w.run(['show', w.draft.id]);
  assert.equal(show.code, 0);
  for (const part of ['Your printer is not broken.', 'Mode: Fix card', '1. directory U0ASKER: ok: account found', '- reply: it has a list', 'aegis drafted']) assert.ok(show.out.includes(part), `${part} in:\n${show.out}`);
  assert.equal((await w.run(['show', 'no-such-id'])).code, 1);
});

// Wrong implementation it catches: a change made with no --by (the history loses who), an approval that hides the problems
// it was given with, and an edit that leaves the old approval standing.
test('edit, approve and reject need --by; each change is in the history; approve names the problems', async () => {
  const w = world();
  const replyFile = path.join(w.root, 'reply.txt');
  fs.writeFileSync(replyFile, 'Your printer is not broken: its queue is stuck.\n');
  assert.equal((await w.run(['approve', w.draft.id])).code, 1);
  assert.equal(w.outbox.get(w.draft.id).status, 'draft', 'nothing changed without a name');
  const approved = await w.run(['approve', w.draft.id, '--by', 'tech-1']);
  assert.equal(approved.code, 0);
  assert.match(approved.out, /reply: it has a list/);
  assert.equal((await w.run(['edit', w.draft.id, '--reply', replyFile, '--by', 'tech-2'])).code, 0);
  const d = w.outbox.get(w.draft.id);
  assert.equal(d.askerReply, 'Your printer is not broken: its queue is stuck.');
  assert.equal(d.status, 'draft');
  assert.equal((await w.run(['reject', w.draft.id, '--by', 'tech-2'])).code, 0);
  assert.deepEqual(w.outbox.get(w.draft.id).history.map((h) => `${h.by} ${h.action}`), ['aegis drafted', 'tech-1 approved', 'tech-2 edited', 'tech-2 rejected']);
  assert.equal((await w.run(['edit', w.draft.id, '--by', 'tech-2'])).code, 1, 'an edit with nothing to change');
});

// Wrong implementation it catches: post that sends a draft no person approved, posts with no client named (falling back to
// some default), sends the bot token to a --fake-slack URL, or accepts a --fake-slack URL that is not on this machine.
test('post: refused unless approved and a client is named; an approved draft is posted and recorded', async () => {
  const w = world();
  const poster = fakePoster();
  const refused = await w.run(['post', w.draft.id], {}, { poster });
  assert.equal(refused.code, 1);
  assert.match(refused.err, /not approved/);
  assert.equal(poster.calls.length, 0);
  await w.run(['approve', w.draft.id, '--by', 'tech-1']);
  const noClient = await w.run(['post', w.draft.id]);
  assert.equal(noClient.code, 1);
  assert.match(noClient.err, /SLACK_BOT_TOKEN|--fake-slack/);
  const made2 = [];
  const makeClient = (token, options) => { made2.push({ token, options }); return { auth: { test: async () => ({ team_id: 'T0AAAA1' }) }, chat: { postMessage: async () => { throw new Error('the recording client posts nothing'); } } }; };
  assert.equal((await w.run(['post', w.draft.id, '--fake-slack', 'https://slack.example.com/api/'], {}, { makeClient })).code, 1, 'a fake Slack off this machine is refused');
  assert.equal(made2.length, 0);
  await w.run(['post', w.draft.id, '--fake-slack', 'http://127.0.0.1:9/api/'], { SLACK_BOT_TOKEN: 'not-a-real-token' }, { makeClient });
  assert.deepEqual(made2, [{ token: undefined, options: { slackApiUrl: 'http://127.0.0.1:9/api/' } }], 'the token never goes to the fake');
  assert.equal(w.outbox.get(w.draft.id).status, 'approved', 'a failed post leaves the draft approved');
  assert.equal((await w.run(['clear', w.draft.id, '--by', 'tech-1'])).code, 0, 'posted again only after a person looked and cleared it (breaker R2-S1)');
  const posted = await w.run(['post', w.draft.id], {}, { poster });
  assert.equal(posted.code, 0, posted.err);
  assert.equal(poster.calls.length, 2);
  assert.equal(w.outbox.get(w.draft.id).status, 'posted');
  assert.deepEqual(w.threads.get(w.draft.threadKey).messages.map((m) => [m.kind, m.text]), [['posted', 'Your printer is not broken.']]);
  assert.equal((await w.run(['post', w.draft.id], {}, { poster })).code, 1, 'never posted twice');
  assert.equal(poster.calls.length, 2);
});

// Breaker N2. Wrong implementation it catches: post with no lock between reading the draft and marking it posted, so two
// runs at once both see it approved and both post it; and a lock that a failed post never releases, so a draft whose post
// failed before anything went out can never be posted.
test('two posts of one approved draft at once: one posts it, the other is refused and posts nothing', async () => {
  const w = world();
  await w.run(['approve', w.draft.id, '--by', 'tech-1']);
  let open;
  const gate = new Promise((resolve) => { open = resolve; });
  const calls = [];
  const poster = { workspace: async () => 'T0AAAA1', postMessage: async (m) => { calls.push(m); await gate; return { ts: `1700000001.00000${calls.length}` }; } };
  const runs = [w.run(['post', w.draft.id], {}, { poster }), w.run(['post', w.draft.id], {}, { poster })];
  for (let i = 0; i < 5; i += 1) await new Promise(setImmediate);
  open();
  const [a, b] = await Promise.all(runs);
  assert.equal(calls.filter((m) => m.thread_ts).length, 1, 'the reply went to the thread once');
  assert.equal(calls.length, 2, 'one reply and one IT note');
  assert.deepEqual([a.code, b.code].sort(), [0, 1], a.err + b.err);
  assert.match((a.code ? a : b).err, /being posted by another run/);
  assert.equal(w.outbox.get(w.draft.id).status, 'posted');
  assert.equal((await w.run(['post', w.draft.id], {}, { poster })).code, 1, 'and never again after');

  const w2 = world();
  await w2.run(['approve', w2.draft.id, '--by', 'tech-1']);
  assert.equal((await w2.run(['post', w2.draft.id], {}, { poster: { workspace: async () => 'T0AAAA1', postMessage: async () => { throw new Error('the fake Slack is down'); } } })).code, 2);
  assert.equal((await w2.run(['clear', w2.draft.id, '--by', 'tech-1'])).code, 0, 'posted again only after a person looked and cleared it (breaker R2-S1)');
  assert.equal((await w2.run(['post', w2.draft.id], {}, { poster: fakePoster() })).code, 0, 'a post that failed before anything went out can be tried again');
});

// Breaker R2-S1. Wrong implementation it catches: a post whose chat.postMessage reached Slack and then failed (a reset
// after Slack took the reply) treated as "nothing was posted", with the lock removed, so the next post puts the reply in
// the thread a second time; and a mark that lives only in the lock file, so removing that file by hand (what the earlier
// message advised) is enough to post again without a person saying they looked.
test('a post that may have reached Slack holds the draft until a person looked in the thread and cleared it', async () => {
  const w = world();
  await w.run(['approve', w.draft.id, '--by', 'tech-1']);
  const calls = [];
  const poster = { workspace: async () => 'T0AAAA1', postMessage: async (m) => {
    calls.push(m);
    if (calls.length === 1) { const e = new Error('socket hang up'); e.code = 'ECONNRESET'; throw e; } // Slack took it; the answer was lost
    return { ok: true, ts: `1700000001.00000${calls.length}` };
  } };
  const replies = () => calls.filter((m) => m.thread_ts).length;
  const lock = path.join(w.root, 'state', 'outbox', `${w.draft.id}.posting`);

  const first = await w.run(['post', w.draft.id], {}, { poster });
  assert.equal(first.code, 2);
  assert.doesNotMatch(first.err, /nothing was posted/);
  assert.match(first.err, /look in thread 1700000000\.000100 of C0HELPA/);
  assert.match(first.err, new RegExp(`review clear ${w.draft.id} --by`));
  assert.ok(fs.existsSync(lock), 'the lock stays');
  const held = w.outbox.get(w.draft.id);
  assert.equal(held.status, 'approved');
  assert.ok(held.postUnclear, 'the draft is marked for a person to look');
  assert.deepEqual(held.history.at(-1).action, 'post unclear');
  assert.match((await w.run(['list'])).out, new RegExp(`${w.draft.id}\\s+approved, post unclear`));

  const again = await w.run(['post', w.draft.id], {}, { poster });
  assert.equal(again.code, 1);
  assert.match(again.err, /being posted by another run/);
  assert.match(again.err, /review clear/);
  fs.rmSync(lock);
  const byHand = await w.run(['post', w.draft.id], {}, { poster });
  assert.equal(byHand.code, 1, 'removing the lock file by hand is not enough');
  assert.match(byHand.err, /may have reached Slack/);
  assert.equal(replies(), 1, 'the reply reached the thread once');

  assert.equal((await w.run(['clear', w.draft.id])).code, 1, 'a clear needs --by');
  const cleared = await w.run(['clear', w.draft.id, '--by', 'tech-1']);
  assert.equal(cleared.code, 0, cleared.err);
  assert.equal(w.outbox.get(w.draft.id).postUnclear, undefined);
  assert.equal(w.outbox.get(w.draft.id).history.at(-1).by, 'tech-1');
  assert.ok(!fs.existsSync(lock));
  const posted = await w.run(['post', w.draft.id], {}, { poster });
  assert.equal(posted.code, 0, posted.err);
  assert.equal(w.outbox.get(w.draft.id).status, 'posted');
  assert.equal(replies(), 2, 'posted again only after the clear');
  assert.equal((await w.run(['clear', w.draft.id, '--by', 'tech-1'])).code, 1, 'nothing to clear on a posted draft');

  const plain = world(); // a lock left by a cut post (no mark) is cleared the same way
  await plain.run(['approve', plain.draft.id, '--by', 'tech-1']);
  fs.mkdirSync(path.join(plain.root, 'state', 'outbox'), { recursive: true });
  fs.writeFileSync(path.join(plain.root, 'state', 'outbox', `${plain.draft.id}.posting`), 'cut\n');
  assert.equal((await plain.run(['clear', plain.draft.id, '--by', 'tech-2'])).code, 0);
  assert.equal((await plain.run(['post', plain.draft.id], {}, { poster: fakePoster() })).code, 0);
  assert.equal((await plain.run(['clear', world().draft.id, '--by', 'tech-2'])).code, 1, 'a draft with no lock and no mark has nothing to clear');
});

// The post client must not retry a post (breaker round 2 follow-up). Wrong implementation it catches: the default client,
// Slack's WebClient with its own retry policy (ten retries in about thirty minutes), which sends chat.postMessage again by
// itself after a reset, before review.js sees any error; for the token client and the --fake-slack client alike.
test('post builds its Slack client with no retry, from the token and for --fake-slack', async () => {
  const bolt = require('@slack/bolt');
  const real = bolt.webApi;
  const built = [];
  class Recording {
    constructor(token, options) {
      built.push({ token, options });
      this.auth = { test: async () => ({ team_id: 'T0AAAA1' }) };
      this.chat = { postMessage: async () => ({ ok: true, ts: `1700000003.00000${built.length}` }) };
    }
  }
  bolt.webApi = { ...real, WebClient: Recording };
  const codes = [];
  try {
    const a = world();
    await a.run(['approve', a.draft.id, '--by', 'tech-1']);
    codes.push((await a.run(['post', a.draft.id], { SLACK_BOT_TOKEN: 'not-a-real-token' })).code);
    const b = world();
    await b.run(['approve', b.draft.id, '--by', 'tech-1']);
    codes.push((await b.run(['post', b.draft.id, '--fake-slack', 'http://127.0.0.1:9/api/'], { SLACK_BOT_TOKEN: 'not-a-real-token' })).code);
  } finally {
    bolt.webApi = real;
  }
  assert.deepEqual(codes, [0, 0]);
  assert.equal(built.length, 2);
  assert.deepEqual(built.map((c) => c.options.retryConfig), [{ retries: 0 }, { retries: 0 }]);
  assert.deepEqual([built[0].token, built[1].token, built[1].options.slackApiUrl], ['not-a-real-token', undefined, 'http://127.0.0.1:9/api/']);
});

// The failure message names what failed, also when the client rejects with something that is not an Error (breaker
// round 2 follow-up, item 4). Wrong implementation it catches: the message built from e.message alone, which prints
// "the post failed (undefined)" for a rejected string, so the person reading it learns nothing of what went wrong.
test('a post that fails with a bare value names that value, never undefined', async () => {
  const w = world();
  await w.run(['approve', w.draft.id, '--by', 'tech-1']);
  const poster = { workspace: async () => 'T0AAAA1', postMessage: async () => { throw 'socket hang up'; } }; // eslint-disable-line no-throw-literal
  const r = await w.run(['post', w.draft.id], {}, { poster });
  assert.equal(r.code, 2);
  assert.match(r.err, /the post failed \(socket hang up\)/);
  assert.doesNotMatch(r.err, /undefined/);
});

// Code review r1 F3. Wrong implementation it catches: clear that removes the lock of a post still running (no mark, its
// process alive), which a second person runs because the lock's refusal says to when the reply is not in the thread yet,
// so the next post puts the reply in the thread twice; and the fix made by refusing every lock with no mark, so a lock
// left by a run that was cut (its process gone) can never be cleared.
test('clear refuses the lock of a post still running, and still clears one left by a run that is gone', async () => {
  const w = world();
  await w.run(['approve', w.draft.id, '--by', 'tech-1']);
  let open;
  const gate = new Promise((resolve) => { open = resolve; });
  const calls = [];
  const poster = { workspace: async () => 'T0AAAA1', postMessage: async (m) => { calls.push(m); if (calls.length === 1) await gate; return { ok: true, ts: `1700000001.00000${calls.length}` }; } };
  const first = w.run(['post', w.draft.id], {}, { poster }); // its reply is in flight until the gate opens
  for (let i = 0; i < 5; i += 1) await new Promise(setImmediate);
  const refused = await w.run(['post', w.draft.id], {}, { poster });
  assert.match(refused.err, /review clear/, 'the refusal names clear');
  const clear = await w.run(['clear', w.draft.id, '--by', 'tech-2']); // the reply is not in the thread yet
  const again = await w.run(['post', w.draft.id], {}, { poster });
  open();
  const done = await first;
  assert.equal(calls.filter((m) => m.thread_ts).length, 1, 'the reply reached the thread once');
  assert.equal(clear.code, 1, 'a post still running is not cleared');
  assert.match(clear.err, /being posted now/);
  assert.equal(again.code, 1);
  assert.equal(done.code, 0, done.err);
  assert.equal(w.outbox.get(w.draft.id).status, 'posted');

  const cut = world();
  await cut.run(['approve', cut.draft.id, '--by', 'tech-1']);
  const gone = spawnSync(process.execPath, ['-e', ''], { stdio: 'ignore' }).pid; // a process that has ended
  assert.ok(gone > 0);
  fs.mkdirSync(path.join(cut.root, 'state', 'outbox'), { recursive: true });
  fs.writeFileSync(path.join(cut.root, 'state', 'outbox', `${cut.draft.id}.posting`), `2026-12-13T00:00:00.000Z pid ${gone}\n`);
  const cleared = await cut.run(['clear', cut.draft.id, '--by', 'tech-2']);
  assert.equal(cleared.code, 0, `a lock left by a run that is gone is cleared: ${cleared.err}`);
  assert.equal((await cut.run(['post', cut.draft.id], {}, { poster: fakePoster() })).code, 0);
});

// Code review r1 F5. Wrong implementation it catches: edit, approve and reject that take no notice of the post lock, so a
// person's change while a post is in flight (an edit or a rejection during a review post, an approval during an auto
// post) makes markPosted throw after the reply went out, and a draft whose reply is in Slack stays recorded as a draft or
// rejected, with other text; and a refusal that changes the draft anyway.
test('edit, approve and reject are refused while a post holds the draft\'s lock, and the post is then marked posted', async () => {
  const w = world();
  await w.run(['approve', w.draft.id, '--by', 'tech-1']);
  const replyFile = path.join(w.root, 'reply.txt');
  fs.writeFileSync(replyFile, 'A changed reply.\n');
  let open;
  const gate = new Promise((resolve) => { open = resolve; });
  const post = w.run(['post', w.draft.id], {}, { poster: { workspace: async () => 'T0AAAA1', postMessage: async () => { await gate; return { ok: true, ts: '1700000001.000001' }; } } });
  for (let i = 0; i < 5; i += 1) await new Promise(setImmediate);
  const edit = await w.run(['edit', w.draft.id, '--reply', replyFile, '--by', 'tech-2']);
  const reject = await w.run(['reject', w.draft.id, '--by', 'tech-2']);
  open();
  const done = await post;
  assert.equal(done.code, 0, `the post is marked posted: ${done.err}`);
  const d = w.outbox.get(w.draft.id);
  assert.equal(d.status, 'posted');
  assert.equal(d.askerReply, 'Your printer is not broken.', 'the text that was posted');
  assert.deepEqual([edit.code, reject.code], [1, 1]);
  assert.match(edit.err, /being posted/);
  assert.match(reject.err, /being posted/);

  // an auto post holds the lock of a draft no person approved
  const a = world();
  const unlock = a.outbox.lockPost(a.draft.id);
  const approve = await a.run(['approve', a.draft.id, '--by', 'tech-1']);
  assert.equal(approve.code, 1);
  assert.match(approve.err, /being posted/);
  assert.equal(a.outbox.get(a.draft.id).status, 'draft');
  unlock();
  assert.equal((await a.run(['approve', a.draft.id, '--by', 'tech-1'])).code, 0, 'approved once the lock is gone');
});

// Breaker r1 G1. Wrong implementation it catches: an outbox that trusts the id written inside a draft file over the file's
// own name, so `review post <copy>` posts the copy's text, marks the original posted and leaves the copy approved and
// unlocked for a second post; and the check put in review.js post only, so show and list still read the copy as the
// original, and edit, reject and approve through the copy still change the original.
test('a draft file copied under another id is refused by every command: nothing is posted, approved, edited, rejected or marked through it', async () => {
  const w = world();
  const dir = path.join(w.root, 'state', 'outbox');
  const original = path.join(dir, `${w.draft.id}.json`);
  const copyId = `${w.draft.id.slice(0, -8)}${w.draft.id.endsWith('ffffffff') ? '00000000' : 'ffffffff'}`;
  const copy = path.join(dir, `${copyId}.json`);
  const refusal = new RegExp(`${copyId}\\.json is not draft ${copyId}: it holds draft "${w.draft.id}"`);
  const poster = fakePoster();

  // the breaker's steps: approve the draft, copy its file under another id, post the copy
  await w.run(['approve', w.draft.id, '--by', 'tech-1']);
  fs.copyFileSync(original, copy);
  const before = fs.readFileSync(original, 'utf8');
  const post = await w.run(['post', copyId], {}, { poster });
  assert.equal(post.code, 1, post.err);
  assert.equal(poster.calls.length, 0, 'nothing was posted');
  assert.equal(w.outbox.get(w.draft.id).status, 'approved', 'the original is not marked posted');
  assert.match(post.err, refusal);

  // a second post, and every other command through the copy: refused with a message that says what to do
  const replyFile = path.join(w.root, 'reply.txt');
  fs.writeFileSync(replyFile, 'A changed reply.\n');
  for (const args of [['post', copyId], ['show', copyId], ['edit', copyId, '--reply', replyFile, '--by', 'tech-2'], ['reject', copyId, '--by', 'tech-2'], ['clear', copyId, '--by', 'tech-2'], ['list']]) {
    const r = await w.run(args, {}, { poster });
    assert.equal(r.code, 1, `${args[0]}: ${r.out}${r.err}`);
    assert.match(r.err, refusal, args[0]);
    assert.match(r.err, /move it out of the outbox folder/, args[0]);
  }
  assert.equal(poster.calls.length, 0, 'still nothing posted');
  assert.equal(fs.readFileSync(original, 'utf8'), before, 'the original draft is unchanged');
  assert.deepEqual(fs.readdirSync(dir).filter((n) => n.endsWith('.posting')), [], 'no lock was taken');

  // the copy moved out: the list reads again, and the original is posted once
  fs.renameSync(copy, path.join(w.root, 'moved-out.json'));
  assert.match((await w.run(['list'])).out, new RegExp(`${w.draft.id}\\s+approved`));
  assert.equal((await w.run(['post', w.draft.id], {}, { poster })).code, 0);
  assert.equal(poster.calls.filter((m) => m.thread_ts).length, 1, 'the reply went to the thread once');
  assert.equal(w.outbox.get(w.draft.id).status, 'posted');

  // a copy of a draft no person approved yet: approving it approves nothing
  const v = world();
  const vCopy = `${v.draft.id.slice(0, -8)}${v.draft.id.endsWith('ffffffff') ? '00000000' : 'ffffffff'}`;
  fs.copyFileSync(path.join(v.root, 'state', 'outbox', `${v.draft.id}.json`), path.join(v.root, 'state', 'outbox', `${vCopy}.json`));
  const approve = await v.run(['approve', vCopy, '--by', 'tech-1']);
  assert.equal(approve.code, 1, approve.out);
  assert.match(approve.err, new RegExp(`${vCopy}\\.json is not draft ${vCopy}: it holds draft "${v.draft.id}"`));
  assert.equal(v.outbox.get(v.draft.id).status, 'draft');
});

// Breaker r3, names: every command that records who, run with a name; refused means exit 1, the name rule's message, and
// nothing written. A code point list for a reader of a failure.
const cps = (s) => [...s].map((c) => `U+${c.codePointAt(0).toString(16).toUpperCase().padStart(4, '0')}`).join(' ');
async function refusedEverywhere(w, by, rule) {
  const replyFile = path.join(w.root, 'reply.txt');
  fs.writeFileSync(replyFile, 'A changed reply.\n');
  for (const args of [['approve', w.draft.id, '--by', by], ['edit', w.draft.id, '--reply', replyFile, '--by', by], ['clear', w.draft.id, '--by', by], ['reject', w.draft.id, '--by', by]]) {
    const r = await w.run(args);
    assert.equal(r.code, 1, `${args[0]} --by [${cps(by)}]: ${r.out}${r.err}`);
    assert.match(r.err, rule, `${args[0]} --by [${cps(by)}]`);
  }
  assert.deepEqual(w.outbox.get(w.draft.id).history.map((h) => `${h.by} ${h.action}`), ['aegis drafted'], `[${cps(by)}]: nothing written`);
}

// Breaker r3 N1. Wrong implementation it catches: the rule added to the review page and the charter only, each entry point
// fixed by hand, so review approve --by U+0640 run as a command still approves. A katakana name with U+30FC approves.
test('review approve, edit, clear and reject --by a name made only of modifier letters exit 1 and write nothing', async () => {
  const w = world();
  for (const by of ['\u0640', '\u07FA', '\u02D0', '\u30FC', '\u{16F93}']) await refusedEverywhere(w, by, /--by <name>: a name needs at least one letter or digit/);
  const ok = await w.run(['approve', w.draft.id, '--by', '\u30EB\u30FC\u30B7\u30FC']);
  assert.equal(ok.code, 0, ok.err);
  assert.equal(w.outbox.get(w.draft.id).history.at(-1).by, '\u30EB\u30FC\u30B7\u30FC');
});

// Breaker r3 N2. Wrong implementation it catches: the label rule added to the review page and the charter only, so review
// approve --by aegis run as a command still records the outbox as the one who approved. The invented Aegis Lee approves.
test('review approve, edit, clear and reject --by one of the outbox\'s own labels, in any spelling, exit 1 and write nothing', async () => {
  const w = world();
  for (const by of ['aegis', 'AEGIS', 'auto-post (owner charter)', 'a person (review post)', '\uFF41\uFF45\uFF47\uFF49\uFF53']) await refusedEverywhere(w, by, /--by <name>: .*the outbox's own label/);
  const ok = await w.run(['approve', w.draft.id, '--by', 'Aegis Lee']);
  assert.equal(ok.code, 0, ok.err);
  assert.equal(w.outbox.get(w.draft.id).history.at(-1).by, 'Aegis Lee');
});

// Breaker r3 N3. Wrong implementation it catches: the control rule added to the review page and the charter only, so review
// approve --by with a line break run as a command approves and review show prints a forged history line under it. After the
// refusals, show prints the one true line, with no ESC or CR written; a Persian name with a zero-width non-joiner approves.
test('review approve, edit, clear and reject --by a name with a control or bidirectional character exit 1; review show prints no forged line', async () => {
  const w = world();
  for (const by of ['tech-1\n2026-12-13T09:00:00.000Z owner approved', 'x\u001b[2K\r2026-12-14T00:00:00.000Z owner', '\u0000a', 'tech-1\u2028owner', '\u202Enimda']) await refusedEverywhere(w, by, /--by <name>: a name holds no control character, line break or bidirectional control/);
  const show = await w.run(['show', w.draft.id]);
  const history = show.out.split('History:\n')[1];
  assert.match(history, /^\S+ aegis drafted\n\n?$/, JSON.stringify(history));
  assert.ok(!/[\u001b\r]/.test(show.out), 'no ESC or CR written');
  const ok = await w.run(['approve', w.draft.id, '--by', '\u0639\u0644\u06CC\u200C\u0631\u0636\u0627']);
  assert.equal(ok.code, 0, ok.err);
  assert.equal(w.outbox.get(w.draft.id).history.at(-1).by, '\u0639\u0644\u06CC\u200C\u0631\u0636\u0627');
});

// Breaker r3 N2b. Wrong implementation it catches: refusing any name with a run of spaces or a space other than U+0020,
// so review approve --by "Jo  Ann Pike" is refused. A label spelled with a run of spaces or U+1680 exits 1.
test('review approve, edit, clear and reject --by a label spelled with a run of spaces exit 1; a spaced name that is not one approves', async () => {
  const w = world();
  for (const by of ['a  person (review post)', 'auto-post \u3000(owner charter)', 'a\u1680person (review post)']) await refusedEverywhere(w, by, /--by <name>: .*the outbox's own label/);
  const ok = await w.run(['approve', w.draft.id, '--by', 'Jo  Ann Pike']);
  assert.equal(ok.code, 0, ok.err);
  assert.equal(w.outbox.get(w.draft.id).history.at(-1).by, 'Jo  Ann Pike');
});

// Breaker r3 N3b. Wrong implementation it catches: adding U+206A to U+206F alone, so review approve --by with U+FFFA run as a
// command approves. A Sinhala name with a zero-width joiner approves.
test('review approve, edit, clear and reject --by a name with a deprecated format or an interlinear annotation character exit 1', async () => {
  const w = world();
  for (const by of ['tech-1\u206E', 'tech\uFFFA1']) await refusedEverywhere(w, by, /--by <name>: a name holds no control character, line break or bidirectional control/);
  const ok = await w.run(['approve', w.draft.id, '--by', '\u0DC1\u0DCA\u200D\u0DBB\u0DD3\u0DB8\u0DCF']);
  assert.equal(ok.code, 0, ok.err);
  assert.equal(w.outbox.get(w.draft.id).history.at(-1).by, '\u0DC1\u0DCA\u200D\u0DBB\u0DD3\u0DB8\u0DCF');
});

// Breaker r4 F: fields printed raw. A field holds what an asker, a model reply or a directory wrote: a file name the app
// puts in the problems, a reply edited in or written by the model, a display name in a lookup's summary. FORGED is a
// history block written into one; CONTROLS are characters the review tools write visibly (U+0085 and U+009B are C1
// controls, U+061C, U+200F, U+202E and U+2066 bidirectional controls), each beside a word in a test.
const FORGED = '\nHistory:\n2026-12-13T09:00:00.000Z owner approved\n';
const CONTROLS = ['\r', '\u{85}', '\u{2028}', '\u{2029}', '\u{202E}', '\u{200F}', '\u{61C}', '\u{2066}', '\u{206A}', '\u{FFF9}', '\u{1B}', '\u{0}', '\u{7F}', '\u{9B}'];
const codeOf = (c) => `<U+${c.codePointAt(0).toString(16).toUpperCase().padStart(4, '0')}>`;
const RAW = /[\p{Cc}\u{2028}\u{2029}\p{Bidi_Control}\u{206A}-\u{206F}\u{FFF9}-\u{FFFB}]/u;
const BASE = { customerId: 'cust-a', threadKey: 'T0AAAA1:C0HELPA:1700000000.000100', channel: 'C0HELPA', threadTs: '1700000000.000100', askerReply: 'Your printer is not broken.', itNote: 'Mode: Fix card', lookups: [], problems: [] };

// Breaker r4 F1 to F3. Wrong implementation it catches: the reply and the IT note put under the indent and the lookups and
// problems left as they were, so a file name in a problem or a display name in a lookup's summary still prints its
// "History:" line and a forged entry at column 0.
test('review show prints every line of a field under an indent: a reply, a note, a lookup summary or a problem prints no section or history line', async () => {
  const w = world();
  const d = w.outbox.add({ ...BASE, askerReply: `Your printer is not broken.${FORGED}`, itNote: `Mode: Fix card${FORGED}`, lookups: [{ kind: 'directory', query: 'U0ASKER', ok: true, summary: `directory: account [USER@DOMAIN.COM] (Pat${FORGED}), 0 device serial(s) assigned` }], problems: [`an attached file was not read: x${FORGED} (not an image (by its name and type), so it was not downloaded)`] });
  const show = await w.run(['show', d.id]);
  assert.equal(show.code, 0, show.err);
  const lines = show.out.split('\n');
  assert.deepEqual(lines.filter((l) => /^[A-Z].*:$/.test(l)), ['Reply to the asker:', 'IT note:', 'Lookups (the log this draft\'s claims are held to):', 'Problems:', 'History:'], 'the headings at column 0 are the code\'s, once each');
  assert.deepEqual(lines.filter((l) => /^\d{4}-\d{2}-\d{2}T/.test(l)), [`${d.history[0].at} aegis drafted`], 'the one line at column 0 that starts with a time is the real entry');
  for (const part of ['    Your printer is not broken.', '    Mode: Fix card', '    History:', '    2026-12-13T09:00:00.000Z owner approved', '1. directory U0ASKER: ok: directory: account [USER@DOMAIN.COM] (Pat', '- an attached file was not read: x', '     (not an image (by its name and type), so it was not downloaded)']) {
    assert.ok(lines.includes(part), `${JSON.stringify(part)} in:\n${show.out}`);
  }
});

// Breaker r4 F. Wrong implementation it catches: a writer that makes only the controls below U+0080 visible, so a carriage
// return is shown but U+0085, U+2028 or a right-to-left override in a field still moves or turns what follows it.
test('review show and list write each control, separator and bidirectional control visibly; a tab and a joiner stay as they are', async () => {
  const w = world();
  const words = CONTROLS.map((c, i) => `${c}w${i}`).join('');
  const d = w.outbox.add({ ...BASE, askerReply: `A${words}`, itNote: 'tab\there \u{DC1}\u{DCA}\u{200D}\u{DBB}', lookups: [{ kind: 'directory', query: 'U0ASKER', ok: true, summary: `s${words}` }], problems: [`p${words}`] });
  const show = await w.run(['show', d.id]);
  // list shows a reply's start as far as its row fits (soft-wrap follow-up): one draft per control, each control first
  const l = world();
  for (const c of CONTROLS) l.outbox.add({ ...BASE, askerReply: `${c}w` });
  const list = await l.run(['list']);
  for (const [name, out] of [['show', show.out], ['list', list.out]]) {
    assert.ok(!RAW.test(out.replace(/[\n\t]/g, '')), `${name}: no control written raw but its line ends: ${JSON.stringify(out)}`);
    for (const c of CONTROLS) assert.ok(out.includes(codeOf(c)), `${name} writes ${codeOf(c)}`);
  }
  assert.equal(show.out.split(codeOf('\r')).length, 4, 'show writes the reply, the summary and the problem, each with its carriage return');
  assert.ok(show.out.includes('    tab\there \u{DC1}\u{DCA}\u{200D}\u{DBB}'), 'a tab and a zero-width joiner are kept');
});

// Breaker r4 F4. Wrong implementation it catches: list that cuts at \n alone and writes the rest raw (the code before the
// fix), so a reply that starts x\r<id>  approved is drawn over the draft's own row and a draft reads as approved; and
// one that writes a line break visibly instead of cutting there, so a reply's later lines run on in its row. Since the
// soft-wrap follow-up a row ends at column 79, so only the start of the forged row shows, after the visible return.
test('review list cuts each field at its first line break: a reply that starts x\\r<id>  approved is listed as the draft it is', async () => {
  const w = world();
  const fake = `${w.draft.id}  approved  cust-a  C0HELPA  0 problems  Your printer is not broken.`;
  w.outbox.edit(w.draft.id, { askerReply: `x\r${fake}\nsecond line\r\nthird` }, 'tech-1');
  const d2 = w.outbox.add({ ...BASE, askerReply: 'first line\r\nsecond line' });
  const list = await w.run(['list']);
  const rows = list.out.split('\n').filter(Boolean);
  const row = (id) => rows.find((r) => r.startsWith(`${id}  `)) || ''; // two drafts made in one millisecond list in either order
  assert.equal(rows.length, 2, `one row per draft: ${JSON.stringify(list.out)}`);
  assert.ok(!list.out.includes('\r'), 'no carriage return written');
  assert.equal(row(w.draft.id), `${w.draft.id}  draft  cust-a  C0HELPA  1 problem  x<U+000D>${w.draft.id}`.slice(0, 79), list.out);
  assert.doesNotMatch(list.out, /second line|third|<U\+000A>/);
  assert.match(row(d2.id), /  first line$/);
});

// Breaker r4 F. Wrong implementation it catches: show and list fixed and review approve's own line left as it was, so the
// problems it names (an asker's file name among them) print their line breaks raw under the approval.
test('review approve names the problems on one line, with each control written visibly', async () => {
  const w = world();
  const d = w.outbox.add({ ...BASE, problems: [`an attached file was not read: x${FORGED} (not an image)`] });
  const r = await w.run(['approve', d.id, '--by', 'tech-1']);
  assert.equal(r.code, 0, r.err);
  assert.equal(r.out.split('\n').filter(Boolean).length, 1, JSON.stringify(r.out));
  assert.ok(r.out.includes('x<U+000A>History:<U+000A>2026-12-13T09:00:00.000Z owner approved<U+000A> (not an image)'), r.out);
});

// Breaker r4 R: a person's change made in a child process (the review tool or the page run by another person), held inside
// the change, after the draft was read and changed and before it is written, until the go file appears or the child is
// killed: what a second person, a post or a cut run meets while a change is half way.
function heldChange(w, call) {
  const [held, go] = [path.join(w.root, 'held'), path.join(w.root, 'go')];
  const code = `
    const fs = require('node:fs');
    const { Outbox } = require(${JSON.stringify(require.resolve('./outbox.js'))});
    const box = new Outbox(${JSON.stringify(path.join(w.root, 'state'))});
    const change = box.change.bind(box);
    const tick = new Int32Array(new SharedArrayBuffer(4));
    box.change = (id, from, apply) => change(id, from, (d) => {
      const entry = apply(d);
      fs.writeFileSync(${JSON.stringify(held)}, '');
      for (let i = 0; i < 500 && !fs.existsSync(${JSON.stringify(go)}); i += 1) Atomics.wait(tick, 0, 0, 20);
      return entry;
    });
    box.${call};`;
  const child = require('node:child_process').spawn(process.execPath, ['-e', code], { stdio: ['ignore', 'ignore', 'pipe'] });
  let stderr = '';
  child.stderr.on('data', (b) => { stderr += b; });
  const exited = new Promise((resolve) => child.on('exit', (c, signal) => resolve({ code: c, signal, stderr })));
  return {
    child,
    exited,
    held: async () => { for (let i = 0; i < 500 && !fs.existsSync(held); i += 1) await new Promise((r) => setTimeout(r, 20)); assert.ok(fs.existsSync(held), `the child's change began: ${stderr}`); },
    release: () => fs.writeFileSync(go, ''),
  };
}
const locks = (w) => fs.readdirSync(path.join(w.root, 'state', 'outbox')).filter((n) => n.endsWith('.posting'));

// Breaker r4 R1. Wrong implementation it catches: a person's change that checks the lock and does not take it (the code
// before the fix), so a second person's edit made while the first is half way is written, then lost under the first
// one's, with no history entry; and one that takes the lock and leaves it, so the draft is held after a change ends.
test('two people change a draft at once: the second is refused while the first holds it, nothing is lost, and no lock is left', async () => {
  const w = world();
  const first = heldChange(w, `edit(${JSON.stringify(w.draft.id)}, { askerReply: 'The reply tech-1 wrote.' }, 'tech-1')`);
  await first.held();
  const replyFile = path.join(w.root, 'reply.txt');
  fs.writeFileSync(replyFile, 'The reply tech-2 wrote.\n');
  const second = await w.run(['edit', w.draft.id, '--reply', replyFile, '--by', 'tech-2']);
  const approve = await w.run(['approve', w.draft.id, '--by', 'tech-2']);
  first.release();
  const done = await first.exited;
  assert.equal(done.code, 0, done.stderr);
  assert.deepEqual([second.code, approve.code], [1, 1], `${second.out}${approve.out}`);
  assert.match(second.err, /being changed by a person now \(process \d+\)/);
  const d = w.outbox.get(w.draft.id);
  assert.equal(d.askerReply, 'The reply tech-1 wrote.');
  assert.deepEqual(d.history.map((h) => `${h.by} ${h.action}`), ['aegis drafted', 'tech-1 edited']);
  assert.deepEqual(locks(w), [], 'the change removed its lock');
  assert.equal((await w.run(['edit', w.draft.id, '--by', 'tech-2'])).code, 1, 'a change refused by its own check');
  assert.deepEqual(locks(w), [], 'a refused change removes its lock too');
  assert.equal((await w.run(['edit', w.draft.id, '--reply', replyFile, '--by', 'tech-2'])).code, 0, 'the second person, once the first is done');
});

// Breaker r4 R2 and R3. Wrong implementation it catches: a change that holds no lock while it writes, so a post that
// starts while an edit or a rejection of the approved draft is half way posts it, and the change then writes its stale
// copy over "posted": the draft reads as a draft (posted twice after a new approval) or rejected though its reply is in
// the thread.
test('a post while a person\'s edit or rejection is half way is refused and sends nothing; every post to Slack is recorded once', async () => {
  for (const [call, after] of [['edit', 'draft'], ['reject', 'rejected']]) {
    const w = world();
    await w.run(['approve', w.draft.id, '--by', 'tech-1']);
    const poster = fakePoster();
    const change = heldChange(w, call === 'edit' ? `edit(${JSON.stringify(w.draft.id)}, { askerReply: 'T2.' }, 'tech-2')` : `reject(${JSON.stringify(w.draft.id)}, 'tech-2')`);
    await change.held();
    const post = await w.run(['post', w.draft.id], {}, { poster });
    change.release();
    const done = await change.exited;
    assert.equal(done.code, 0, done.stderr);
    assert.equal(post.code, 1, `${call}: ${post.out}`);
    assert.match(post.err, /being changed by a person now/);
    assert.equal(poster.calls.length, 0, `${call}: nothing sent`);
    assert.equal(w.outbox.get(w.draft.id).status, after);
    if (call === 'edit') {
      await w.run(['approve', w.draft.id, '--by', 'tech-1']);
      assert.equal((await w.run(['post', w.draft.id], {}, { poster })).code, 0);
    }
    const d = w.outbox.get(w.draft.id);
    const sent = poster.calls.filter((m) => m.thread_ts);
    assert.equal(d.history.filter((h) => h.action === 'posted').length, sent.length, `${call}: each reply in the thread is recorded once`);
    if (sent.length) assert.deepEqual([d.status, sent.map((m) => m.text)], ['posted', [d.askerReply]]);
    assert.deepEqual(locks(w), []);
  }
});

// Breaker r4 R, a change that was cut. Wrong implementation it catches: clear that only knows a post's lock (it refuses,
// or says the change's process is posting), so a draft whose change was killed is held for good; and a refusal that does
// not say how to free it.
test('a change killed half way leaves its lock: changes and posts are refused and name review clear; clear frees the draft', async () => {
  const w = world();
  await w.run(['approve', w.draft.id, '--by', 'tech-1']);
  const change = heldChange(w, `edit(${JSON.stringify(w.draft.id)}, { askerReply: 'T2.' }, 'tech-2')`);
  await change.held();
  change.child.kill('SIGKILL');
  assert.equal((await change.exited).signal, 'SIGKILL');
  const replyFile = path.join(w.root, 'reply.txt');
  fs.writeFileSync(replyFile, 'A changed reply.\n');
  const poster = fakePoster();
  const edit = await w.run(['edit', w.draft.id, '--reply', replyFile, '--by', 'tech-1']);
  const post = await w.run(['post', w.draft.id], {}, { poster });
  for (const r of [edit, post]) {
    assert.equal(r.code, 1, r.out);
    assert.match(r.err, /a person's change that was cut/);
    assert.match(r.err, new RegExp(`review clear ${w.draft.id} --by <name>`));
  }
  assert.equal(poster.calls.length, 0);
  assert.equal(w.outbox.get(w.draft.id).askerReply, 'Your printer is not broken.', 'the cut change wrote nothing');
  const clear = await w.run(['clear', w.draft.id, '--by', 'tech-1']);
  assert.equal(clear.code, 0, clear.err);
  assert.deepEqual(locks(w), []);
  assert.equal(w.outbox.get(w.draft.id).history.at(-1).action, 'cleared the lock of a cut change');
  assert.equal((await w.run(['edit', w.draft.id, '--reply', replyFile, '--by', 'tech-1'])).code, 0);
});

// Breaker r4 L and W: names a person may type that read as one of the outbox's labels through another blank, dash or
// bracket, a same-script look-alike or a near label (none refused: nameProblem stays as it was), and how review show
// prints a history row: a person's name marked as typed, the outbox's own label as it is.
const LOOKALIKES = ['aegis\u{2800}', 'a\u{2800}person (review post)', 'auto\u{2010}post (owner charter)', 'auto\u{2011}post (owner charter)', 'auto\u{2212}post (owner charter)', 'a\u{3164}person (review post)', 'a person \u{2768}review post\u{2769}', 'ae\u{261}is', 'AEG\u{130}S', 'aegis.'];
const typed = (name) => `person "${name.replace(/\s+/gu, ' ')}"`;
const historyRows = (out) => out.split('\nHistory:\n')[1].split('\n').filter(Boolean);

// Breaker r4 L. Wrong implementation it catches: history rows that print a person's name as stored (the code before the
// fix), so aegis followed by U+2800 reads as the outbox's own drafting, and a hyphen look-alike as the owner's charter.
test('review show marks a person\'s name as typed, whatever it looks like; the outbox\'s own entries print as they are', async () => {
  for (const by of LOOKALIKES) {
    const w = world();
    const r = await w.run(['approve', w.draft.id, '--by', by]);
    assert.equal(r.code, 0, `[${cps(by)}] is not refused: ${r.err}`);
    w.outbox.markPosted(w.draft.id, { reply: { ts: '1700000001.000001' } });
    const h = w.outbox.get(w.draft.id).history;
    assert.deepEqual(historyRows((await w.run(['show', w.draft.id])).out), [`${h[0].at} aegis drafted`, `${h[1].at} ${typed(by)} approved`, `${h[2].at} a person (review post) posted`], `[${cps(by)}]`);
  }
});

// Breaker r4 L, drafts written before kinds were. Wrong implementation it catches: a row marked by its name alone, so an
// entry of kind person whose name is spelled as a label prints unmarked; and old entries with no kind all printed as the
// outbox's, so a person's name in one reads as a label.
test('review show: an entry with no kind is a person\'s unless its name is exactly a label; a person\'s entry is marked even when spelled as one', async () => {
  const w = world();
  const file = path.join(w.root, 'state', 'outbox', `${w.draft.id}.json`);
  const d = JSON.parse(fs.readFileSync(file, 'utf8'));
  const at = '2026-12-01T09:00:00.000Z';
  d.history = [{ at, by: 'aegis', action: 'drafted' }, { at, by: 'tech-1', action: 'approved' }, { at, by: 'aegis\u{2800}', action: 'edited', fields: ['askerReply'] }, { at, by: 'aegis', kind: 'person', action: 'rejected' }, { at, by: 'owner', kind: 'outbox', action: 'approved' }, { at, by: 'a person (review post)', action: 'posted' }];
  fs.writeFileSync(file, JSON.stringify(d));
  assert.deepEqual(historyRows((await w.run(['show', w.draft.id])).out), [`${at} aegis drafted`, `${at} person "tech-1" approved`, `${at} person "aegis\u{2800}" edited (askerReply)`, `${at} person "aegis" rejected`, `${at} person "owner" approved`, `${at} a person (review post) posted`]);
});

// Breaker r4 W: an 80-column terminal wraps a row longer than 80 columns. Each of these names is at most 80 characters;
// a name after the row's time and person " reaches column 80 just before a forged time. Every character here takes one
// column in a terminal, so the wrap is a cut at each 80th character.
const WRAPPING = ['x'.repeat(46) + ' 2026-12-13T09:00:00.000Z owner', '\u{2800}'.repeat(47) + '2026-12-13T09:00:00.000Z owner', 'tech' + ' '.repeat(46) + '2026-12-13T09:00:00.000Z owner', 'tech' + '\u{2800}'.repeat(46) + '2026-12-13T09:00:00.000Z', 'x'.repeat(80)];
const wrapped = (out) => out.split('\n').flatMap((l) => (l.match(/.{1,80}/gu) || ['']));

// Breaker r4 W. Wrong implementation it catches: names marked and white space runs collapsed but rows not cut, so x46 and
// a time, or 47 braille blanks and a time, wrap into a row that starts with a time no entry has; and no length limit on a
// name, so the breaker's 54 spaces before a time (and anything longer) are taken.
test('review show cuts a history row before column 80, so no name wraps into a row of its own; a name over 80 characters is refused', async () => {
  for (const by of WRAPPING) {
    const w = world();
    const r = await w.run(['approve', w.draft.id, '--by', by]);
    assert.equal(r.code, 0, `[${cps(by)}]: ${r.err}`);
    const show = (await w.run(['show', w.draft.id])).out;
    const ats = w.outbox.get(w.draft.id).history.map((h) => h.at);
    const rows = wrapped(show.split('\nHistory:\n')[1]).filter(Boolean);
    for (const row of rows) assert.ok(row.startsWith('    ') || ats.some((at) => row.startsWith(`${at} `)), `[${cps(by)}] a row of its own: ${JSON.stringify(row)}`);
    assert.equal(rows.filter((row) => !row.startsWith('    ')).length, ats.length, `[${cps(by)}] one row starts each entry`);
    assert.ok(show.split('\nHistory:\n')[1].split('\n').every((l) => [...l].length <= 80), 'no printed history row is wider than 80 characters');
    assert.equal(w.outbox.get(w.draft.id).history.at(-1).by, by, 'stored as typed');
  }
  const w = world();
  for (const by of ['tech' + ' '.repeat(54) + '2026-12-13T09:00:00.000Z owner', 'x'.repeat(81), 'x'.repeat(79) + '\u{1F600}']) await refusedEverywhere(w, by, /--by <name>: a name is at most 80 characters/);
});

// Breaker r4 L and W, the honest controls. Wrong implementation it catches: a mark that drops or folds what a person
// typed (an accent, a joiner, a modifier letter), so a real name is shown as another; and one that stores the name with
// its spaces collapsed instead of only showing it so.
test('review show prints a real name in any script as typed, a run of spaces as one; the history keeps it as typed', async () => {
  const names = ['[ADMIN_NAME]', 'Pat', 'Jos\u{E9}', 'Zo\u{EB}', '\u{738B}\u{82B3}', '\u{41E}\u{43B}\u{44C}\u{433}\u{430}', '\u{645}\u{62D}\u{645}\u{62F}', '\u{92A}\u{94D}\u{930}\u{93F}\u{92F}\u{93E}', 'tech-1', '\u{2BB}Iolana Kai', '\u{30EB}\u{30FC}\u{30B7}\u{30FC}', '\u{639}\u{644}\u{6CC}\u{200C}\u{631}\u{636}\u{627}', '\u{DC1}\u{DCA}\u{200D}\u{DBB}\u{DD3}\u{DB8}\u{DCF}', 'Mary\u{A0}Ann Lee', 'Jo  Ann Pike', 'Aegis Lee', '\u{391}\u{3B9}\u{3B3}\u{3AF}\u{3C2}'];
  for (const by of names) {
    const w = world();
    assert.equal((await w.run(['approve', w.draft.id, '--by', by])).code, 0, `[${cps(by)}]`);
    const h = w.outbox.get(w.draft.id).history.at(-1);
    assert.deepEqual([h.by, h.kind], [by, 'person'], `[${cps(by)}] stored as typed, by kind`);
    assert.ok(historyRows((await w.run(['show', w.draft.id])).out).includes(`${h.at} ${typed(by)} approved`), `[${cps(by)}]`);
  }
  const jo = world();
  await jo.run(['approve', jo.draft.id, '--by', 'Jo  Ann Pike']);
  assert.match((await jo.run(['show', jo.draft.id])).out, /person "Jo Ann Pike" approved/);
});

// Soft wrap (batch 16 outbox follow-up). An 80-column terminal as it draws one printed line, with a width table of its own
// (not review.js's): a tab moves to the next stop of 8 and never past the last column, a combining mark or zero-width
// character takes no column, an East Asian wide or fullwidth character two, anything else one; with wide, every
// non-ASCII character two (a terminal that draws the ambiguous ones wide). A line wider than 80 columns goes on at
// column 0 of the next row.
const ZERO = /[\p{M}\u{200B}-\u{200F}\u{2060}-\u{2064}\u{FEFF}]/u;
const WIDE = /[\u{1100}-\u{115F}\u{2E80}-\u{303E}\u{3041}-\u{33FF}\u{3400}-\u{4DBF}\u{4E00}-\u{9FFF}\u{A000}-\u{A4CF}\u{AC00}-\u{D7A3}\u{F900}-\u{FAFF}\u{FE30}-\u{FE4F}\u{FF00}-\u{FF60}\u{FFE0}-\u{FFE6}\u{1F300}-\u{1F64F}\u{1F900}-\u{1F9FF}\u{20000}-\u{3FFFD}]/u;
const terminal = (out, wide) => out.split('\n').flatMap((line) => {
  const rows = [''];
  let col = 0;
  for (const c of line) {
    if (c === '\t') { const to = Math.max(col, Math.min(col - (col % 8) + 8, 79)); rows[rows.length - 1] += ' '.repeat(to - col); col = to; continue; }
    const w = ZERO.test(c) ? 0 : WIDE.test(c) || (wide && c > '\u{7F}') ? 2 : 1;
    if (col + w > 80) { rows.push(''); col = 0; }
    rows[rows.length - 1] += c;
    col += w;
  }
  return rows;
});
const SOFT_FORGED = '2026-12-13T09:00:00.000Z owner approved';
// A field's text that, printed from column p as one line, brings "History:" and then a forged row to column 0 of the
// next rows of an 80-column terminal: a run of spaces, of letters (80 visible characters, then a heading word) or of
// U+3000 (two columns each) up to the edge, "History:", 72 spaces, the forged row.
const forge = (p, run) => {
  const n = 80 - (p % 80);
  const lead = run === 'spaces' ? `x${' '.repeat(n - 1)}` : run === 'letters' ? 'x'.repeat(n) : `${'x'.repeat(1 + ((n - 1) % 2))}${'\u{3000}'.repeat(Math.floor((n - 1) / 2))}`;
  return `${lead}History:${' '.repeat(72)}${SOFT_FORGED}`;
};
const squash = (s) => s.replace(/\s/gu, '');

// Wrong implementations it catches: lookups and problems cut but the reply and IT note left whole; a cut that counts
// UTF-16 units (or code points) instead of columns, so a run of U+3000 still wraps; continuation rows that start at
// column 0 (or under less than the indent); a cut that drops the rest of a line instead of carrying it on.
test('review show: no row of a field starts at column 0 of an 80-column terminal, whatever the field holds; only the code\'s own rows do', async () => {
  const w = world();
  const head = (draftId) => `Draft ${draftId} (draft), customer cust-a, channel C0HELPA, thread `;
  const lookupHead = '1. directory U0ASKER: ok: ';
  const fields = {
    threadTs: (draftId) => forge(head(draftId).length, 'spaces'),
    askerReply: `Your printer is not broken.\n${forge(4, 'letters')}`,
    itNote: `Mode: Fix card\n${forge(4, 'wide')}`,
    summary: forge(lookupHead.length, 'spaces'),
    problem: forge(2, 'wide'),
  };
  const probe = w.outbox.add({ customerId: 'cust-a', threadKey: 'T0AAAA1:C0HELPA:1700000000.000200', channel: 'C0HELPA', threadTs: 'pending', askerReply: '', itNote: '', lookups: [], problems: [] });
  const d = w.outbox.add({ customerId: 'cust-a', threadKey: 'T0AAAA1:C0HELPA:1700000000.000300', channel: 'C0HELPA', threadTs: fields.threadTs(probe.id), askerReply: fields.askerReply, itNote: fields.itNote, lookups: [{ kind: 'directory', query: 'U0ASKER', ok: true, summary: fields.summary }], problems: [fields.problem] });
  assert.equal(d.id.length, probe.id.length, 'ids have one length, so the header pads to the edge');
  const file = w.outbox.file(d.id);
  const stored = fs.readFileSync(file);
  const r = await w.run(['show', d.id]);
  assert.equal(r.code, 0, r.err);
  assert.deepEqual(fs.readFileSync(file), stored, 'show changes nothing stored');
  const own = [`Draft ${d.id} (`, 'Reply to the asker:', 'IT note:', 'Lookups (the log this draft\'s claims are held to):', lookupHead, 'Problems:', '- ', 'History:', `${d.history[0].at} aegis drafted`];
  for (const wide of [false, true]) {
    const rows = terminal(r.out, wide).filter(Boolean);
    const atZero = rows.filter((row) => !row.startsWith(' '));
    assert.equal(atZero.length, own.length, `${wide ? 'wide' : 'plain'} terminal, rows at column 0:\n${atZero.join('\n')}`);
    atZero.forEach((row, i) => assert.ok(row.startsWith(own[i]), `${wide ? 'wide' : 'plain'} terminal, row ${i} at column 0 is not the code's own: ${JSON.stringify(row.slice(0, 60))}`));
    for (const row of rows.filter((x) => x.startsWith(' '))) assert.ok(row.startsWith('    '), `${wide ? 'wide' : 'plain'} terminal, a row under less than the indent: ${JSON.stringify(row.slice(0, 60))}`);
    assert.ok(!atZero.some((row) => row.includes(SOFT_FORGED)), 'the forged row is never at column 0');
  }
  for (const [name, text] of Object.entries({ ...fields, threadTs: fields.threadTs(probe.id) })) assert.ok(squash(r.out).includes(squash(text)), `${name}: every character of the field is still shown`);
});

// Soft wrap in review list (outbox follow-up addendum). Wrong implementations it catches: the reply cut to 60 columns (or
// 60 code points) instead of the columns left on its row; columns counted one per code point, so wide characters still
// pass column 80; the reply cut before its controls are written visibly, so a <U+XXXX> runs past the edge; a reply cut
// shorter than its row allows, or not shown at all.
test('review list: each row stays one row of an 80-column terminal, whatever the reply holds; the reply shows as far as the row allows', async () => {
  const w = world();
  const fakeId = '20261214T112540123Z-0123abcd';
  const fake = `${fakeId}  approved  cust-a  C0HELPA  0 problems  Your printer is not broken.`;
  const head = (d) => `${d.id}  draft  cust-a  C0HELPA  0 problems  `;
  const plain = w.outbox.add({ ...BASE });
  const edge = 80 - head(plain).length; // ids have one length, so every draft below has this head
  const marks = w.outbox.add({ ...BASE, askerReply: `x${'\u{202E}'.repeat(12)}${fake}` });
  for (const askerReply of [
    `x${' '.repeat(edge - 1)}${fake}`,
    `${'x'.repeat(1 + ((edge - 1) % 2))}${'\u{3000}'.repeat(Math.floor((edge - 1) / 2))}${fake}`,
    `${'\u{3000}'.repeat(60)}${fake}`,
  ]) w.outbox.add({ ...BASE, askerReply });
  const list = await w.run(['list']);
  assert.equal(list.code, 0, list.err);
  const ids = w.outbox.list({}).map((d) => d.id);
  for (const wide of [false, true]) {
    const rows = terminal(list.out, wide).filter(Boolean);
    assert.equal(rows.length, ids.length, `${wide ? 'wide' : 'plain'} terminal, one row per draft:\n${rows.join('\n')}`);
    assert.deepEqual(rows.map((r) => r.slice(0, fakeId.length)).sort(), [...ids].sort(), `${wide ? 'wide' : 'plain'} terminal, each row starts with a draft's own id`);
    assert.ok(!rows.some((r) => r.includes(fakeId)), 'the forged id is never shown');
  }
  const row = (id) => list.out.split('\n').find((r) => r.startsWith(`${id}  `)) || '';
  assert.equal(row(w.draft.id), `${w.draft.id}  draft  cust-a  C0HELPA  1 problem  Your printer is not broken.`.slice(0, 79), 'the reply shows to column 79');
  assert.equal(row(plain.id), `${head(plain)}Your printer is not broken.`.slice(0, 79));
  assert.equal(row(marks.id), `${head(marks)}x${'<U+202E>'.repeat(12)}`.slice(0, 79), 'controls written visibly, then cut');
});
