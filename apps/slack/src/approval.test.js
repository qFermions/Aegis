'use strict';
require('../e2e/loopback-only.js');
// approval.test.js: commercial package 1, through review.js and the fake Slack on 127.0.0.1. A person's approval covers
// exactly what they read and where it goes, checked again before anything is sent; the reply and the IT note are each sent
// once or stop for a person; and no cut, race, restart or restored backup sends one twice.
// No socket tripwire here, as in launch.test.js: under the battery's tripwire run every test is skipped with that reason.
// Run: node --test apps/slack/src/approval.test.js

const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const nodeTest = require('node:test');

const review = require('./review.js');
const { Outbox } = require('./outbox.js');
const { ThreadStore } = require('./threads.js');
const { reviewCode } = require('./approval.js');
const { withAttempt } = require('./fakes.js');
const { startFakeSlack } = require('../e2e/fake-slack.js');

const SKIP = process.env.AEGIS_NETWORK_TRIPWIRE === '1'
  && 'the socket tripwire is loaded (the battery\'s tripwire run) and refuses the loopback sockets these tests need; plain node --test runs them';
const test = (name, fn) => nodeTest(name, { skip: SKIP, timeout: 60000 }, fn);
const TEAM = 'T0AAAA1';
const REPLY = 'Turn the printer off, wait, and turn it on again.';

async function until(done, what, ms = 15000) {
  const end = Date.now() + ms;
  while (!done()) {
    if (Date.now() > end) throw new Error(`timed out waiting for ${what}`);
    await new Promise((r) => setTimeout(r, 15));
  }
}

// One placeholder customer, a fake Slack, and review.js run in this process as a person runs it.
async function world(t, { onPost = null } = {}) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'aegis-slack-approval-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const state = path.join(root, 'state');
  for (const d of [state, path.join(root, 'guides')]) fs.mkdirSync(d);
  const slack = await startFakeSlack({ teamId: TEAM, onPost });
  t.after(() => slack.close());
  const file = path.join(root, 'config.json');
  const configure = (change = {}) => fs.writeFileSync(file, JSON.stringify({ stateDir: state, customers: [{ id: 'cust-a', teamId: TEAM, helpChannels: ['C0HELPA', 'C0HELPB'], itChannel: 'C0ITA', guidesDir: path.join(root, 'guides'), directory: { kind: 'fake', file: 'x' }, ...change }] }));
  configure();
  const box = new Outbox(state);
  let n = 0;
  const w = {
    root, state, slack, file, configure, box,
    threads: new ThreadStore(state),
    add: (fields = {}) => {
      n += 1;
      const threadTs = `17000${String(n).padStart(5, '0')}.000100`;
      return box.add({ customerId: 'cust-a', threadKey: `${TEAM}:C0HELPA:${threadTs}`, channel: 'C0HELPA', threadTs, messageTs: threadTs, askerReply: REPLY, itNote: 'Mode: Fix card', lookups: [], problems: [], ...fields });
    },
    run: async (args) => {
      const out = [];
      const err = [];
      const code = await review.main([...withAttempt(box, args), '--config', file], {}, { out: (s) => out.push(s), err: (s) => err.push(s) });
      return { code, out: out.join(''), err: err.join('') };
    },
    // the review code as a person reads it: in the first row review show prints, which no field of the draft can write
    codeOf: async (id) => (/^Draft \S+ \(\w+\), review code ([0-9a-f]{16})\n/.exec((await w.run(['show', id])).out) || [])[1] || 'none',
    approve: async (id, by = 'tech-1') => w.run(['approve', id, '--by', by, '--code', await w.codeOf(id)]),
    post: (id) => w.run(['post', id, '--fake-slack', slack.apiUrl]),
    write: (name, text) => { const f = path.join(root, name); fs.writeFileSync(f, text); return f; },
    patch: (id, change) => { const d = JSON.parse(fs.readFileSync(box.file(id), 'utf8')); change(d); fs.writeFileSync(box.file(id), JSON.stringify(d)); },
    // what is really in Slack: the posts it took
    customer: () => ({ ...JSON.parse(fs.readFileSync(file, 'utf8')).customers[0] }),
    // an older copy of the state folder put back; the send log beside it goes too unless it is kept
    restore: (backup, { log = false } = {}) => { fs.rmSync(state, { recursive: true }); fs.cpSync(backup, state, { recursive: true }); if (!log) fs.rmSync(box.log.file, { force: true }); },
    backup: (name = 'backup') => { const b = path.join(root, name); fs.cpSync(state, b, { recursive: true }); return b; },
    replies: () => slack.posts().filter((c) => c.taken && c.body.thread_ts),
    notes: () => slack.posts().filter((c) => c.taken && !c.body.thread_ts),
    // review.js in a process of its own, to be cut
    child: (args) => {
      const c = spawn(process.execPath, [path.join(__dirname, 'review.js'), ...args, '--config', file], { env: { PATH: process.env.PATH }, stdio: 'ignore' });
      return { kill: () => c.kill('SIGKILL'), gone: new Promise((r) => c.on('exit', (code, signal) => r({ code, signal }))) };
    },
  };
  return w;
}

// Wrong implementation it catches: approve that takes whatever is stored when it runs, so a text the person never saw goes
// out in their name; a code that is optional; and a code over the reply alone.
test('an approval covers only what the person read: a change after show is refused, with who made it, and a code is required', async (t) => {
  const w = await world(t);
  const d = w.add();
  const read = await w.codeOf(d.id);
  const reply = w.write('reply.txt', 'Call the vendor about the printer.\n');
  assert.equal((await w.run(['edit', d.id, '--reply', reply, '--by', 'tech-2', '--code', read])).code, 0);
  const stale = await w.run(['approve', d.id, '--by', 'tech-1', '--code', read]);
  assert.equal(stale.code, 1, `approved a text nobody read: ${stale.out}`);
  assert.match(stale.err, /not what you read/);
  assert.match(stale.err, /revision 2/);
  assert.match(stale.err, /tech-2/);
  for (const more of [[], ['--code', '0'.repeat(16)], ['--code', '']]) assert.equal((await w.run(['approve', d.id, '--by', 'tech-1', ...more])).code, 1, JSON.stringify(more));
  assert.equal(w.box.get(d.id).status, 'draft');
  const note = w.write('note.txt', 'Mode: Fix card, second look\n');
  const second = await w.codeOf(d.id);
  assert.equal((await w.run(['edit', d.id, '--note', note, '--by', 'tech-2', '--code', second])).code, 0);
  assert.equal((await w.run(['approve', d.id, '--by', 'tech-1', '--code', second])).code, 1, 'a changed IT note is a change');
  assert.equal((await w.approve(d.id)).code, 0);
  assert.equal((await w.post(d.id)).code, 0);
  assert.deepEqual(w.replies().map((c) => c.body.text), ['Call the vendor about the printer.']);
  assert.match(w.notes()[0].body.text, /second look$/);
});

// Wrong implementation it catches: an edit that does not say what it was made from, so the second of two people writes over
// the first one's change without seeing it; and a stale reject that throws the other person's change away.
test('an edit made from an older revision is refused, and so is a reject that names one; a reject with no code can always stop a draft', async (t) => {
  const w = await world(t);
  const d = w.add();
  const read = await w.codeOf(d.id);
  const [one, two] = [w.write('one.txt', 'The text tech-1 wrote.\n'), w.write('two.txt', 'The text tech-2 wrote.\n')];
  assert.equal((await w.run(['edit', d.id, '--reply', one, '--by', 'tech-1', '--code', read])).code, 0);
  const stale = await w.run(['edit', d.id, '--reply', two, '--by', 'tech-2', '--code', read]);
  assert.equal(stale.code, 1, stale.out);
  assert.match(stale.err, /not what you read/);
  assert.equal((await w.run(['edit', d.id, '--reply', two, '--by', 'tech-2'])).code, 1, 'an edit says what it was made from');
  assert.equal(w.box.get(d.id).askerReply, 'The text tech-1 wrote.');
  assert.equal((await w.run(['reject', d.id, '--by', 'tech-2', '--code', read])).code, 1, 'a reject of a text that is gone');
  assert.equal(w.box.get(d.id).status, 'draft');
  assert.equal((await w.run(['reject', d.id, '--by', 'tech-2'])).code, 0);
  assert.equal((await w.run(['edit', d.id, '--reply', two, '--by', 'tech-1', '--code', await w.codeOf(d.id)])).code, 1, 'an edit after a rejection');
  assert.equal(w.box.get(d.id).status, 'rejected');
});

// Wrong implementation it catches: a post that trusts the word approved, so what the file or the config says at that moment
// goes out: another text, another thread, or the internal note into another channel.
test('the approval is checked again before anything is sent: a text, a thread, a channel or a customer changed since is refused and named', async (t) => {
  const w = await world(t);
  const cases = [
    ['the reply', (id) => w.patch(id, (d) => { d.askerReply = 'Other words.'; }), /text changed/],
    ['the IT note', (id) => w.patch(id, (d) => { d.itNote = 'Other words.'; }), /text changed/],
    ['the thread', (id) => w.patch(id, (d) => { d.threadTs = '1700099999.000100'; d.threadKey = `${TEAM}:C0HELPA:1700099999.000100`; }), /thread was .* is 1700099999\.000100 now/],
    ['the channel', (id) => w.patch(id, (d) => { d.channel = 'C0HELPB'; d.threadKey = `${TEAM}:C0HELPB:${d.threadTs}`; }), /channel was C0HELPA .* is C0HELPB now/],
    ['a channel the thread key does not name', (id) => w.patch(id, (d) => { d.channel = 'C0HELPB'; }), /thread key/],
    ['the IT channel', () => w.configure({ itChannel: 'C0ITB' }), /IT channel was C0ITA .* is C0ITB now/],
    ['the workspace', () => { w.configure({ teamId: 'T0BBBB2' }); w.slack.teamId = 'T0BBBB2'; }, /thread key|workspace/],
    ['the customer', () => w.configure({ id: 'cust-b' }), /customer/],
  ];
  for (const [what, change, says] of cases) {
    const d = w.add();
    assert.equal((await w.approve(d.id)).code, 0, what);
    change(d.id);
    const r = await w.post(d.id);
    assert.equal(r.code, 1, `${what}: ${r.out}`);
    assert.match(r.err, says, what);
    assert.equal(w.slack.posts().length, 0, `${what}: nothing was sent`);
    w.configure();
    w.slack.teamId = TEAM;
  }
  // read again and approved again, it goes where the config says now
  const d = w.add();
  await w.approve(d.id);
  w.configure({ itChannel: 'C0ITB' });
  assert.equal((await w.post(d.id)).code, 1);
  const again = await w.approve(d.id, 'tech-2');
  assert.equal(again.code, 0, again.err);
  assert.equal((await w.post(d.id)).code, 0);
  assert.deepEqual(w.notes().map((c) => c.body.channel), ['C0ITB']);
});

// Wrong implementation it catches: a post that never asks whose token it holds, so a draft of one workspace goes out with
// the token of another.
test('a Slack client of another workspace sends nothing, and the draft stays approved with no hold', async (t) => {
  const w = await world(t);
  const d = w.add();
  await w.approve(d.id);
  w.slack.teamId = 'T0BBBB2';
  const r = await w.post(d.id);
  assert.equal(r.code, 1, r.out);
  assert.match(r.err, /T0BBBB2.*T0AAAA1/);
  assert.equal(w.slack.posts().length, 0);
  w.slack.teamId = TEAM;
  assert.equal((await w.post(d.id)).code, 0);
});

// Wrong implementation it catches: an old approval taken as good because the word is there; and one that can never be
// approved again because it already reads approved.
test('a draft approved before approvals named what was read is refused until a person reads and approves it again', async (t) => {
  const w = await world(t);
  const d = w.add();
  w.patch(d.id, (x) => { delete x.revision; x.status = 'approved'; x.history.push({ at: '2026-12-01T00:00:00.000Z', by: 'tech-1', kind: 'person', action: 'edited', fields: ['itNote'] }, { at: '2026-12-01T00:00:01.000Z', by: 'tech-1', kind: 'person', action: 'approved' }); });
  const r = await w.post(d.id);
  assert.equal(r.code, 1, r.out);
  assert.match(r.err, /approved before/);
  assert.equal(w.slack.posts().length, 0);
  assert.match((await w.run(['show', d.id])).out, /revision 2/i, 'an old draft counts its edits');
  const again = await w.approve(d.id);
  assert.equal(again.code, 0, again.err);
  assert.equal((await w.post(d.id)).code, 0);
  assert.equal(w.replies().length, 1);
});

// Wrong implementation it catches: one mark for both messages, so a note that was lost is either never sent or sent by
// sending the reply again; and a second post that sends an uncertain note with nobody having looked.
test('the reply is in the thread and the answer to the IT note is lost: a person says whether the note is there, and only the note is sent again', async (t) => {
  const w = await world(t, { onPost: (call, n) => (n === 2 ? 'lost' : null) });
  const d = w.add();
  await w.approve(d.id);
  const first = await w.post(d.id);
  assert.equal(first.code, 2);
  assert.match(first.err, /review reconcile .* --message note/);
  assert.equal(w.box.get(d.id).status, 'posted');
  assert.match((await w.run(['list'])).out, /IT note unclear/);
  const blind = await w.post(d.id);
  assert.equal(blind.code, 1, blind.out);
  assert.match(blind.err, /IT note may already be in Slack/);
  assert.equal(w.slack.posts().length, 2, 'nothing more was sent');
  assert.equal((await w.run(['clear', d.id, '--by', 'tech-1'])).code, 1, 'clear speaks of the reply only');
  const looked = await w.run(['reconcile', d.id, '--message', 'note', '--result', 'missing', '--by', 'tech-1']);
  assert.equal(looked.code, 0, looked.err);
  const second = await w.post(d.id);
  assert.equal(second.code, 0, second.err);
  assert.deepEqual([w.replies().length, w.notes().length], [1, 1]);
  assert.equal((await w.post(d.id)).code, 1, 'and never again after');
  assert.deepEqual(w.threads.get(d.threadKey).messages.map((m) => m.kind), ['posted'], 'the thread record holds the reply once');
});

// Wrong implementation it catches: a note Slack plainly refused held like an uncertain one, or an uncertain one retried
// like a refusal.
test('Slack refuses the IT note: no look is needed, and a second post sends only the note', async (t) => {
  const w = await world(t, { onPost: (call, n) => (n === 2 ? { error: 'not_in_channel' } : n === 4 ? { error: 'internal_error' } : null) });
  const d = w.add();
  await w.approve(d.id);
  const first = await w.post(d.id);
  assert.equal(first.code, 2);
  assert.match(first.err, /Slack refused the IT note .*not_in_channel/);
  assert.equal((await w.post(d.id)).code, 0);
  assert.deepEqual([w.replies().length, w.notes().length], [1, 1]);
  // Slack says of internal_error that part of the call may have worked: uncertain, not refused. The reply fails here
  const e = w.add();
  await w.approve(e.id);
  assert.equal((await w.post(e.id)).code, 2);
  assert.ok(w.box.get(e.id).postUnclear);
  assert.equal((await w.post(e.id)).code, 1);
});

// Wrong implementation it catches: only "not there" can be said, so a person who finds the reply has no way on but to send
// it again or leave the note unsent.
test('the reply reached the thread and its answer was lost: found with its ts, it is never sent again, and the note goes out', async (t) => {
  const w = await world(t, { onPost: (call, n) => (n === 1 ? 'drop' : null) });
  const d = w.add();
  await w.approve(d.id);
  assert.equal((await w.post(d.id)).code, 2);
  assert.equal(w.replies().length, 1);
  const found = await w.run(['reconcile', d.id, '--message', 'reply', '--result', 'found', '--ts', w.replies()[0].ts, '--by', 'tech-1']);
  assert.equal(found.code, 0, found.err);
  assert.equal(w.box.get(d.id).status, 'posted');
  assert.equal((await w.run(['edit', d.id, '--reply', w.write('x.txt', 'x'), '--by', 'tech-1', '--code', await w.codeOf(d.id)])).code, 1, 'a reply that is out is not edited');
  assert.equal((await w.post(d.id)).code, 0);
  assert.deepEqual([w.replies().length, w.notes().length], [1, 1]);
  assert.deepEqual(w.threads.get(d.threadKey).messages.map((m) => [m.kind, m.ts]), [['posted', w.replies()[0].ts]]);
});

// Wrong implementation it catches: a mark written only after Slack answers, so a run killed in between leaves a draft that
// reads as never sent.
test('a run killed while the reply is on its way, and one killed while the note is: what went out is never sent again', async (t) => {
  const w = await world(t, { onPost: (call, n) => (n === 1 || n === 4 ? 'hang' : null) });
  const a = w.add();
  await w.approve(a.id);
  const first = w.child(['post', a.id, '--fake-slack', w.slack.apiUrl]);
  await until(() => w.replies().length === 1, 'the reply');
  first.kill();
  assert.equal((await first.gone).signal, 'SIGKILL');
  assert.equal((await w.post(a.id)).code, 1);
  fs.rmSync(w.box.lockFile(a.id));
  const byHand = await w.post(a.id);
  assert.equal(byHand.code, 1, `the lock removed by hand is not a look in the thread: ${byHand.out}`);
  assert.equal(w.replies().length, 1);
  assert.equal((await w.run(['reconcile', a.id, '--message', 'reply', '--result', 'found', '--ts', w.replies()[0].ts, '--by', 'tech-1'])).code, 0);
  assert.equal((await w.post(a.id)).code, 0); // the note, the second post Slack sees
  assert.deepEqual([w.replies().length, w.notes().length], [1, 1]);

  const b = w.add();
  await w.approve(b.id);
  const second = w.child(['post', b.id, '--fake-slack', w.slack.apiUrl]); // its reply is answered, its note hangs
  await until(() => w.notes().length === 2, 'the note');
  second.kill();
  await second.gone;
  assert.equal((await w.post(b.id)).code, 1);
  const cleared = await w.run(['clear', b.id, '--by', 'tech-1']);
  assert.equal(cleared.code, 0, cleared.err);
  assert.equal(w.box.get(b.id).status, 'posted', 'its reply is out');
  const blind = await w.post(b.id);
  assert.equal(blind.code, 1);
  assert.match(blind.err, /IT note may already be in Slack/);
  assert.equal((await w.run(['reconcile', b.id, '--message', 'note', '--result', 'found', '--ts', w.notes()[1].ts, '--by', 'tech-1'])).code, 0);
  assert.equal((await w.post(b.id)).code, 1, 'nothing is left to send');
  assert.deepEqual([w.replies().length, w.notes().length], [2, 2]);
});

// Decision 28, breaker round 5 row 16. Wrong implementation it catches: a clear that judges the hold in one step and
// removes whatever hold is there in another, so the second of two people removes a live post's hold and a third run sends
// the reply a second time.
test('two people clear one held post while it is posted again: one clear counts, a live post keeps its hold, and one reply is in the thread', async (t) => {
  let open;
  const gate = new Promise((r) => { open = r; });
  const w = await world(t, { onPost: (call, n) => (n === 1 ? 'lost' : call.body.thread_ts ? gate : null) });
  const d = w.add();
  await w.approve(d.id);
  assert.equal((await w.post(d.id)).code, 2);
  const [held, go] = [path.join(w.root, 'held'), path.join(w.root, 'go')];
  // the second person's clear, in a process of its own, stopped after it read the draft and before it writes it
  const slow = spawn(process.execPath, ['-e', `
    const fs = require('node:fs');
    const { Outbox } = require(${JSON.stringify(require.resolve('./outbox.js'))});
    const box = new Outbox(${JSON.stringify(w.state)});
    const change = box.change.bind(box);
    const tick = new Int32Array(new SharedArrayBuffer(4));
    box.change = (id, from, apply) => change(id, from, (x) => {
      const entry = apply(x);
      fs.writeFileSync(${JSON.stringify(held)}, '');
      for (let i = 0; i < 500 && !fs.existsSync(${JSON.stringify(go)}); i += 1) Atomics.wait(tick, 0, 0, 20);
      return entry;
    });
    box.clearPost(${JSON.stringify(d.id)}, 'tech-2', { attempt: '1' });`], { stdio: 'ignore' });
  const ended = new Promise((r) => slow.on('exit', r));
  await until(() => fs.existsSync(held), 'the slow clear');
  const quick = await w.run(['clear', d.id, '--by', 'tech-1']);
  const live = w.post(d.id);
  await new Promise((r) => setTimeout(r, 300)); // its reply is on its way when the first clear was allowed to end
  fs.writeFileSync(go, '');
  await ended;
  const third = w.post(d.id);
  await new Promise((r) => setTimeout(r, 300));
  open();
  const codes = [(await live).code, (await third).code];
  assert.equal(w.replies().length, 1, `the reply is in the thread ${w.replies().length} times (clear ${quick.code}, posts ${codes})`);
  assert.equal(w.notes().length, 1);
  assert.equal(w.box.get(d.id).history.filter((h) => /^cleared/.test(h.action)).length, 1, 'one clear is recorded');
  assert.equal(w.box.get(d.id).status, 'posted');
  assert.deepEqual(fs.readdirSync(w.box.dir), [`${d.id}.json`], 'nothing is left beside the draft');
});

// Decision 28. Wrong implementation it catches: timings read before and written after another person's change, so a
// rejection made in that instant is gone and the draft can be approved and sent.
test('the timings of a draft never write over a person\'s change, and never make a read code stale', async (t) => {
  const w = await world(t);
  const d = w.add();
  const other = new Outbox(w.state);
  const box = new Outbox(w.state);
  const get = box.get.bind(box);
  let tried = null;
  box.get = (id) => {
    const x = get(id);
    if (!tried) { tried = { rejected: false }; try { other.reject(id, 'tech-1'); tried.rejected = true; } catch (e) { tried.why = e.message; } }
    return x;
  };
  try { box.setTimings(d.id, { seconds: { total: 1 } }); } catch (e) { assert.match(e.message, /timings/); }
  assert.ok(tried);
  assert.equal(w.box.get(d.id).status, tried.rejected ? 'rejected' : 'draft', `a rejection was accepted and then lost: ${JSON.stringify(tried)}`);
  const e = w.add();
  const read = await w.codeOf(e.id);
  w.box.setTimings(e.id, { seconds: { total: 2 } });
  assert.equal((await w.run(['approve', e.id, '--by', 'tech-1', '--code', read])).code, 0);
});

// Wrong implementation it catches: the record of what was sent kept only in the state folder, so an older copy of the
// folder, or of one draft, reads as never sent and is sent again.
test('a state folder or one draft restored from a backup is not sent again: the post it made since is known', async (t) => {
  for (const what of ['the folder, approved', 'the folder, not yet approved', 'one draft']) {
    const w = await world(t);
    const d = w.add();
    const [backup, one] = [path.join(w.root, 'backup'), path.join(w.root, 'one.json')];
    if (what.endsWith('not yet approved')) fs.cpSync(w.state, backup, { recursive: true });
    await w.approve(d.id);
    if (!fs.existsSync(backup)) fs.cpSync(w.state, backup, { recursive: true });
    fs.copyFileSync(w.box.file(d.id), one);
    assert.equal((await w.post(d.id)).code, 0, what);
    if (what === 'one draft') fs.copyFileSync(one, w.box.file(d.id));
    else { fs.rmSync(w.state, { recursive: true }); fs.cpSync(backup, w.state, { recursive: true }); }
    assert.notEqual(w.box.get(d.id).status, 'posted', `${what}: the copy is older than the post`);
    await w.approve(d.id);
    const again = await w.post(d.id);
    assert.equal(again.code, 1, `${what}: ${again.out}`);
    assert.deepEqual([w.replies().length, w.notes().length], [1, 1], `${what}: each message is in Slack once`);
    const cleared = await w.run(['clear', d.id, '--by', 'tech-1']);
    assert.equal(cleared.code, 0, `${what}: ${cleared.err}`);
    assert.equal(w.box.get(d.id).status, 'posted', what);
  }
});

// Wrong implementation it catches: a missing record read as "nothing was sent", so a folder brought to another computer, or
// restored without the record beside it, posts drafts that were posted after the backup.
test('a folder restored without its send log posts nothing until a person says so, and then each open draft waits for a look', async (t) => {
  const w = await world(t);
  const sent = w.add();
  await w.approve(sent.id);
  assert.equal((await w.post(sent.id)).code, 0);
  const open = w.add();
  await w.approve(open.id);
  const beside = fs.readdirSync(w.root).filter((n) => /^state\./.test(n));
  assert.equal(beside.length, 1, `one record beside the state folder: ${beside}`);
  fs.rmSync(path.join(w.root, beside[0]));
  const refused = await w.post(open.id);
  assert.equal(refused.code, 1, refused.out);
  assert.match(refused.err, /review restored --by/);
  assert.equal((await w.run(['restored'])).code, 1, 'a person says who they are');
  const said = await w.run(['restored', '--by', 'tech-1']);
  assert.equal(said.code, 0, said.err);
  assert.match(said.out, new RegExp(open.id));
  assert.equal((await w.post(open.id)).code, 1, 'it may have been posted after the backup');
  assert.equal(w.replies().length, 1);
  for (const m of ['reply', 'note']) assert.equal((await w.run(['reconcile', open.id, '--message', m, '--result', 'missing', '--by', 'tech-1'])).code, 0, m);
  assert.equal((await w.post(open.id)).code, 1, 'its approval may have been taken back since the backup');
  assert.equal((await w.approve(open.id)).code, 0);
  const posted = await w.post(open.id);
  assert.equal(posted.code, 0, posted.err);
  assert.deepEqual([w.replies().length, w.notes().length], [2, 2]);
  const fresh = w.add();
  await w.approve(fresh.id);
  assert.equal((await w.post(fresh.id)).code, 0, 'a draft made since needs no look');
});

// Wrong implementation it catches: a folder with no record of any send taken as a new one, so a copy made before the first
// post, brought to another computer, posts what was posted since; and a new draft that makes an empty log there, which
// hides that the real one is missing.
test('a folder moved without its send log before anything was posted from it posts nothing until a person says so', async (t) => {
  const w = await world(t);
  const d = w.add();
  await w.approve(d.id);
  const [backup, log] = [path.join(w.root, 'backup'), path.join(w.root, 'state.sends.jsonl')];
  fs.cpSync(w.state, backup, { recursive: true });
  assert.equal((await w.post(d.id)).code, 0);
  for (const f of [w.state, log]) fs.rmSync(f, { recursive: true });
  fs.cpSync(backup, w.state, { recursive: true });
  const fresh = w.add();
  await w.approve(fresh.id);
  for (const id of [d.id, fresh.id]) {
    const r = await w.post(id);
    assert.equal(r.code, 1, `${id === d.id ? 'the old draft' : 'a new one'}: ${r.out}`);
    assert.match(r.err, /review restored --by/);
  }
  assert.equal(w.replies().length, 1, 'the reply is in the thread once');
  assert.equal((await w.run(['restored', '--by', 'tech-1'])).code, 0);
  assert.equal((await w.run(['reconcile', d.id, '--message', 'reply', '--result', 'found', '--ts', w.replies()[0].ts, '--by', 'tech-1'])).code, 0);
  assert.equal(w.replies().length, 1);
});

// Wrong implementation it catches: a record that cannot be read taken as an empty one.
test('a send log that cannot be read stops every post and names the file', async (t) => {
  const w = await world(t);
  const a = w.add();
  await w.approve(a.id);
  assert.equal((await w.post(a.id)).code, 0);
  const b = w.add();
  await w.approve(b.id);
  const log = path.join(w.root, fs.readdirSync(w.root).find((n) => /^state\./.test(n)));
  fs.appendFileSync(log, '{"id":"2026');
  const r = await w.post(b.id);
  assert.equal(r.code, 1);
  assert.ok(r.err.includes(log), r.err);
  assert.equal(w.replies().length, 1);
});

// Wrong implementation it catches: "found" taken with no message named, with the asker's own message, with a reply that is
// already another draft's, or with a message in another channel, so a reply that never arrived is recorded as sent.
test('a look in Slack names one uncertain message, and "found" names a message that can be it', async (t) => {
  const w = await world(t, { onPost: (call, n) => (n === 3 ? 'drop' : null) });
  const other = w.add();
  await w.approve(other.id);
  assert.equal((await w.post(other.id)).code, 0);
  const d = w.add();
  await w.approve(d.id);
  assert.equal((await w.run(['reconcile', d.id, '--message', 'reply', '--result', 'missing', '--by', 'tech-1'])).code, 1, 'nothing is uncertain yet');
  assert.equal((await w.post(d.id)).code, 2);
  const say = (...more) => w.run(['reconcile', d.id, ...more]);
  const link = (channel) => `https://slack.example.com/archives/${channel}/p${w.replies()[1].ts.replace('.', '')}?thread_ts=${d.threadTs}`;
  for (const more of [
    ['--message', 'reply', '--result', 'found', '--by', 'tech-1'],
    ['--message', 'reply', '--result', 'found', '--ts', 'yesterday', '--by', 'tech-1'],
    ['--message', 'reply', '--result', 'found', '--ts', d.messageTs, '--by', 'tech-1'],
    ['--message', 'reply', '--result', 'found', '--ts', w.replies()[0].ts, '--by', 'tech-1'],
    ['--message', 'reply', '--result', 'found', '--ts', link('C0ITA'), '--by', 'tech-1'],
    ['--message', 'both', '--result', 'missing', '--by', 'tech-1'],
    ['--message', 'reply', '--result', 'maybe', '--by', 'tech-1'],
    ['--message', 'note', '--result', 'missing', '--by', 'tech-1'],
    ['--message', 'reply', '--result', 'missing'],
  ]) assert.equal((await say(...more)).code, 1, more.join(' '));
  assert.ok(w.box.get(d.id).postUnclear, 'still held');
  const found = await say('--message', 'reply', '--result', 'found', '--ts', link('C0HELPA'), '--by', 'tech-1');
  assert.equal(found.code, 0, `the link Slack copies names the message: ${found.err}`);
  assert.equal(w.box.get(d.id).delivery.reply.ts, w.replies()[1].ts);
});

// Wrong implementation it catches: a second press of the same button recorded as a second approval, or shown as an error;
// and a second person's approval swallowed as if it were the first one's.
test('the same person approving the same text twice is one approval; another person\'s is refused', async (t) => {
  const w = await world(t);
  const d = w.add();
  const read = await w.codeOf(d.id);
  for (let i = 0; i < 2; i += 1) assert.equal((await w.run(['approve', d.id, '--by', 'tech-1', '--code', read])).code, 0);
  assert.equal((await w.run(['approve', d.id, '--by', 'tech-2', '--code', read])).code, 1);
  assert.equal(w.box.get(d.id).history.filter((h) => h.action === 'approved').length, 1);
});

// Wrong implementation it catches: a person who cannot see where the note goes before they approve it.
test('review show names the revision, both destinations and what became of each message', async (t) => {
  const w = await world(t);
  const d = w.add();
  const before = (await w.run(['show', d.id])).out;
  for (const word of ['Revision 1', 'T0AAAA1', 'C0HELPA', d.threadTs, 'C0ITA']) assert.ok(before.includes(word), `${word} in:\n${before}`);
  assert.match(before, /not sent/);
  await w.approve(d.id);
  await w.post(d.id);
  assert.ok((await w.run(['show', d.id])).out.includes(w.notes()[0].ts));
});

// ── found by the independent review of package 1 ────────────────────────────────────────────────
const say = (w, id, message, result, ...more) => w.run(['reconcile', id, '--message', message, '--result', result, '--by', 'tech-1', ...more]);

// Wrong implementation it catches: a look in Slack applied to whatever attempt is open when the command runs, so what a
// person saw before a second attempt frees that second one, which did reach Slack, and the reply is sent twice.
test('a look names the attempt it was about: one made before a later attempt frees nothing', async (t) => {
  for (const how of ['reconcile', 'clear']) {
    const w = await world(t, { onPost: (call, n) => ({ 1: 'lost', 2: 'drop' }[n] || null) });
    const look = (attempt, by) => w.run(how === 'clear' ? ['clear', d.id, '--by', by, '--attempt', attempt] : ['reconcile', d.id, '--message', 'reply', '--result', 'missing', '--by', by, '--attempt', attempt]);
    const d = w.add();
    await w.approve(d.id);
    assert.equal((await w.post(d.id)).code, 2); // it never arrived: tech-1 and tech-2 both look now
    assert.equal((await look('1', 'tech-2')).code, 0);
    assert.equal((await w.post(d.id)).code, 2); // this one arrived, and its answer was lost
    const old = await look('1', 'tech-1');
    assert.equal(old.code, 1, `${how}: an old look freed the second attempt: ${old.out}`);
    assert.match(old.err, /look again/i);
    assert.equal((await w.post(d.id)).code, 1);
    assert.equal(w.replies().length, 1, `${how}: the reply is in the thread once`);
    const silent = await review.main([...(how === 'clear' ? ['clear', d.id] : ['reconcile', d.id, '--message', 'reply', '--result', 'missing']), '--by', 'tech-1', '--config', w.file], {}, { out: () => {}, err: () => {} });
    assert.equal(silent, 1, `${how}: a look that names no attempt`);
    assert.equal((await say(w, d.id, 'reply', 'found', '--ts', w.replies()[0].ts, '--attempt', '2')).code, 0);
    assert.equal((await w.post(d.id)).code, 0);
    assert.deepEqual([w.replies().length, w.notes().length], [1, 1], how);
  }
});

// Wrong implementation it catches: a guard that asks only whether the send log exists, so the first clear, reconcile or cut
// restored makes a nearly empty one and every draft posted since the backup is sent again.
test('a folder restored without its send log stays shut until every open draft is held: no clear, reconcile or cut restored opens it', async (t) => {
  const w = await world(t, { onPost: (call, n) => (n === 1 ? 'lost' : null) });
  const [a, b] = [w.add(), w.add()];
  await w.approve(a.id);
  assert.equal((await w.post(a.id)).code, 2);
  await w.approve(b.id);
  const old = w.backup();
  assert.equal((await w.post(b.id)).code, 0);
  w.restore(old);
  for (const args of [['clear', a.id, '--by', 'tech-1'], ['reconcile', a.id, '--message', 'reply', '--result', 'missing', '--by', 'tech-1']]) {
    const r = await w.run(args);
    assert.equal(r.code, 1, `${args[0]}: ${r.out}`);
    assert.match(r.err, /review restored --by/);
  }
  assert.equal((await w.post(b.id)).code, 1);
  const hold = w.box.lock(b.id); // a run still holds draft b, so restored cannot
  assert.equal((await w.run(['restored', '--by', 'tech-1'])).code, 2);
  hold();
  const between = await w.post(b.id);
  assert.equal(between.code, 1, `a restored that did not hold every draft opened the folder: ${between.out}`);
  assert.match(between.err, /review restored --by/);
  assert.equal((await w.run(['restored', '--by', 'tech-1'])).code, 0);
  assert.equal((await w.post(b.id)).code, 1, 'held for a look');
  assert.equal(w.replies().length, 1, 'the reply of draft b is in the thread once');
});

// Wrong implementation it catches: a restored draft held only for the texts its old file has, so a reply written and posted
// since the backup cannot be recorded as found and goes out again; and the empty old text kept as what was posted.
test('a draft that had no reply in the backup is held for one all the same', async (t) => {
  const w = await world(t, { onPost: (call, n) => (n === 2 ? { error: 'is_archived' } : null) });
  const d = w.add({ askerReply: '' });
  const old = w.backup();
  await w.run(['edit', d.id, '--reply', w.write('r.txt', 'Written by hand.'), '--by', 'tech-1', '--code', await w.codeOf(d.id)]);
  await w.approve(d.id);
  assert.equal((await w.post(d.id)).code, 2);
  w.restore(old);
  assert.equal((await w.run(['restored', '--by', 'tech-1'])).code, 0);
  const found = await say(w, d.id, 'reply', 'found', '--ts', w.replies()[0].ts);
  assert.equal(found.code, 0, found.err);
  assert.equal(w.box.get(d.id).status, 'posted');
  assert.match(w.threads.get(d.threadKey).messages.at(-1).text, /not known here/, 'the record does not claim to know the text');
  assert.equal((await say(w, d.id, 'note', 'missing')).code, 0);
  assert.equal((await w.approve(d.id)).code, 0);
  assert.equal((await w.post(d.id)).code, 0);
  assert.deepEqual([w.replies().length, w.notes().length], [1, 1]);
});

// Wrong implementation it catches: a post that asks for a new approval of the IT note while approve refuses every posted
// draft, so the note can never be sent; an approval of the note that lets the sent reply be edited; and a note a person
// posted by hand that cannot be recorded.
test('an IT note left over after its reply can be read and approved again, or recorded as posted by hand', async (t) => {
  const w = await world(t, { onPost: (call, n) => ([2, 5].includes(n) ? { error: 'is_archived' } : null) });
  const d = w.add();
  await w.approve(d.id);
  assert.equal((await w.post(d.id)).code, 2);
  assert.equal((await w.approve(d.id)).code, 1, 'its approval still covers it');
  w.configure({ itChannel: 'C0ITB' });
  assert.match((await w.post(d.id)).err, /IT channel was C0ITA .* is C0ITB now/);
  assert.equal((await w.run(['approve', d.id, '--by', 'tech-1', '--code', '0'.repeat(16)])).code, 1, 'only what was read');
  assert.equal((await w.run(['edit', d.id, '--reply', w.write('x.txt', 'x'), '--by', 'tech-1', '--code', await w.codeOf(d.id)])).code, 1);
  const again = await w.approve(d.id);
  assert.equal(again.code, 0, again.err);
  assert.equal(w.box.get(d.id).status, 'posted');
  assert.equal((await w.post(d.id)).code, 0);
  assert.deepEqual([w.replies().length, w.notes().map((c) => c.body.channel)], [1, ['C0ITB']]);
  const e = w.add();
  await w.approve(e.id);
  assert.equal((await w.post(e.id)).code, 2);
  const byHand = await say(w, e.id, 'note', 'found', '--ts', '1900000009.000001');
  assert.equal(byHand.code, 0, byHand.err);
  assert.equal((await w.post(e.id)).code, 1, 'nothing is left to send');
  assert.equal(w.notes().length, 1);
});

// Wrong implementation it catches: an approval that a person took back after the backup, by an edit or a reject, counted
// again because the old file says approved; and the old file's text recorded as the reply that is in Slack.
test('an approval that came back with a backup sends nothing until a person reads and approves again', async (t) => {
  const w = await world(t, { onPost: (call, n) => (n === 2 ? { error: 'is_archived' } : null) });
  const d = w.add({ itNote: 'Note A' });
  await w.approve(d.id);
  const old = w.backup();
  await w.run(['edit', d.id, '--reply', w.write('b.txt', 'Reply B.'), '--note', w.write('n.txt', 'Note B'), '--by', 'tech-1', '--code', await w.codeOf(d.id)]);
  await w.approve(d.id);
  assert.equal((await w.post(d.id)).code, 2); // reply B is out, note B was refused
  w.restore(old, { log: true });
  assert.equal((await w.post(d.id)).code, 1, 'before anybody ran a thing');
  const cleared = await w.run(['clear', d.id, '--by', 'tech-1']);
  assert.equal(cleared.code, 0, cleared.err);
  const early = await w.post(d.id);
  assert.equal(early.code, 1, `note A went out beside reply B: ${early.out}`);
  assert.equal(w.notes().length, 0);
  assert.doesNotMatch(JSON.stringify(w.threads.get(d.threadKey).messages.filter((m) => m.ts === w.replies()[0].ts && m.text === REPLY)), /ts/, 'the record does not say reply A was posted');
  assert.equal((await w.approve(d.id)).code, 0);
  assert.equal((await w.post(d.id)).code, 0);
  assert.deepEqual([w.replies().map((c) => c.body.text), w.notes().length], [['Reply B.'], 1]);

  const r = w.add();
  await w.approve(r.id);
  const before = w.backup('before-reject');
  assert.equal((await w.run(['reject', r.id, '--by', 'tech-2'])).code, 0);
  w.restore(before, { log: true });
  assert.equal((await w.run(['restored', '--by', 'tech-1'])).code, 0);
  for (const m of ['reply', 'note']) assert.equal((await say(w, r.id, m, 'missing')).code, 0);
  const sent = await w.post(r.id);
  assert.equal(sent.code, 1, `a rejected draft was posted after a restore: ${sent.out}`);
  assert.match(sent.err, /restored from a backup after it was approved/);
  assert.equal(w.replies().length, 1);
});

// Wrong implementation it catches: a folder from before this version read as one that lost its send log after its first
// edit, so nobody can post and every open draft must be looked up in Slack.
test('a state folder from before this version: an edited old draft and an untouched one are both approved and posted', async (t) => {
  const w = await world(t);
  const [a, b] = [w.add(), w.add()];
  for (const d of [a, b]) w.patch(d.id, (x) => { delete x.revision; });
  fs.rmSync(w.box.log.file);
  assert.equal((await w.run(['edit', a.id, '--reply', w.write('a.txt', 'New words.'), '--by', 'tech-1', '--code', await w.codeOf(a.id)])).code, 0);
  for (const d of [a, b]) {
    assert.equal((await w.approve(d.id)).code, 0);
    const r = await w.post(d.id);
    assert.equal(r.code, 0, r.err);
  }
  assert.equal(w.replies().length, 2);
});

// Wrong implementation it catches: the log read before the drafts, so another person's post that lands in between makes the
// folder look restored and a good post is refused.
test('another draft posted while the folder is checked does not read as a lost send log', async (t) => {
  const w = await world(t);
  const [x, y] = [w.add(), w.add()];
  await w.approve(y.id);
  const box = new Outbox(w.state);
  const records = box.log.records.bind(box.log);
  let other = false;
  box.log.records = () => {
    const r = records();
    if (!other) {
      other = true;
      const hold = w.box.lockPost(y.id);
      w.box.record(y.id, hold, 'reply', { state: 'sending', channel: 'C0HELPA' }, { code: reviewCode(w.box.get(y.id), w.customer()), customer: w.customer() });
      hold();
    }
    return r;
  };
  box.requireWholeLog();
  assert.ok(other);
  assert.ok(x.id);
});

// Wrong implementation it catches: the thread record written only when the reply itself was settled, so after a cut during
// the IT note the next session never learns what the asker was told.
test('the thread record holds the reply whichever message a person settled', async (t) => {
  for (const result of ['found', 'missing']) {
    const w = await world(t, { onPost: (call, n) => (n === 2 ? 'hang' : null) });
    const d = w.add();
    await w.approve(d.id);
    const cut = w.child(['post', d.id, '--fake-slack', w.slack.apiUrl]);
    await until(() => w.notes().length === 1, 'the note');
    cut.kill();
    await cut.gone;
    const settled = await say(w, d.id, 'note', result, ...(result === 'found' ? ['--ts', w.notes()[0].ts] : []));
    assert.equal(settled.code, 0, settled.err);
    assert.deepEqual(((w.threads.get(d.threadKey) || {}).messages || []).map((m) => [m.kind, m.ts, m.text]), [['posted', w.replies()[0].ts, REPLY]], result);
  }
});

// Wrong implementation it catches: a post cut under the version before this one, which left only its lock, read as never
// sent, so the person who found the reply can only clear it and send it again.
test('a post cut before this version left only its lock: a person can say the reply is there', async (t) => {
  const w = await world(t);
  const d = w.add();
  w.patch(d.id, (x) => { delete x.revision; x.status = 'approved'; });
  fs.rmSync(w.box.log.file);
  const gone = spawn(process.execPath, ['-e', ''], { stdio: 'ignore' });
  await new Promise((r) => gone.on('exit', r));
  fs.writeFileSync(w.box.lockFile(d.id), `2026-12-13T00:00:00.000Z pid ${gone.pid}\n`);
  assert.match((await w.run(['show', d.id])).out.replace(/\n {4}/g, ''), /reply goes to[^:]*: may be in Slack from attempt 0/);
  const found = await say(w, d.id, 'reply', 'found', '--ts', '1900000001.000001');
  assert.equal(found.code, 0, found.err);
  assert.equal(w.box.get(d.id).status, 'posted');
});

// Wrong implementation it catches: a restore with the send log kept that sends a person to look for messages the log says
// were sent, with commands that then refuse; and a link to the IT note refused because the backup held no channel for it.
test('after a restore, what the log knows is recorded at once, and the link of a found message is taken', async (t) => {
  const w = await world(t);
  const d = w.add();
  const early = w.backup('early');
  await w.approve(d.id);
  const old = w.backup();
  assert.equal((await w.post(d.id)).code, 0);
  w.restore(old, { log: true });
  const said = await w.run(['restored', '--by', 'tech-1']);
  assert.equal(said.code, 0, said.err);
  assert.doesNotMatch(said.out, new RegExp(d.id), 'nothing of it is left to look for');
  assert.equal(w.box.get(d.id).status, 'posted');
  assert.deepEqual(w.threads.get(d.threadKey).messages.map((m) => m.ts), [w.replies()[0].ts]);
  w.restore(early);
  assert.match((await w.run(['restored', '--by', 'tech-1'])).out, new RegExp(`review reconcile ${d.id} --message note`), 'each command is written out');
  const link = (c) => `https://slack.example.com/archives/${c.body.channel}/p${c.ts.replace('.', '')}`;
  const note = await say(w, d.id, 'note', 'found', '--ts', link(w.notes()[0]));
  assert.equal(note.code, 0, note.err);
  assert.equal((await say(w, d.id, 'reply', 'found', '--ts', link(w.replies()[0]))).code, 0);
  assert.equal((await w.post(d.id)).code, 1);
  assert.deepEqual([w.replies().length, w.notes().length], [1, 1]);
});

// Wrong implementation it catches: a sent IT note that blocks every change of the draft, so a reply a person did not find
// can be neither sent nor stopped.
test('a draft whose IT note is out and whose reply is not can still be approved, posted or rejected, but its note is not edited', async (t) => {
  const w = await world(t);
  const [a, b] = [w.add(), w.add()];
  fs.rmSync(w.box.log.file);
  assert.equal((await w.run(['restored', '--by', 'tech-1'])).code, 0);
  for (const [i, d] of [a, b].entries()) {
    assert.equal((await say(w, d.id, 'reply', 'missing')).code, 0);
    assert.equal((await say(w, d.id, 'note', 'found', '--ts', `190000000${i}.000001`)).code, 0);
  }
  assert.equal((await w.run(['edit', a.id, '--note', w.write('n.txt', 'x'), '--by', 'tech-1', '--code', await w.codeOf(a.id)])).code, 1);
  const ok = await w.approve(a.id);
  assert.equal(ok.code, 0, ok.err);
  assert.equal((await w.post(a.id)).code, 0);
  assert.deepEqual([w.replies().length, w.notes().length], [1, 0]);
  assert.equal((await w.run(['reject', b.id, '--by', 'tech-1'])).code, 0);
});

// Wrong implementation it catches: messages that name only clear after an uncertain post, so a person who found the reply
// has no way on, or clears it and sends it again; and an error printed with the draft's own control characters.
test('every message after an uncertain post says what to run when the reply is there and when it is not', async (t) => {
  const w = await world(t, { onPost: (call, n) => (n === 1 ? 'drop' : null) });
  const d = w.add();
  await w.approve(d.id);
  const code = await w.codeOf(d.id);
  const said = [await w.post(d.id), await w.post(d.id), await w.run(['reject', d.id, '--by', 'tech-1']), await w.run(['edit', d.id, '--reply', w.write('x.txt', 'x'), '--by', 'tech-1', '--code', code])];
  for (const r of said) {
    assert.ok(r.err.includes(`review reconcile ${d.id} --message reply --attempt 1 --result found --ts`), r.err);
    assert.ok(r.err.includes(`review clear ${d.id} --by <name> --attempt 1`), r.err);
  }
  const e = w.add();
  await w.approve(e.id);
  w.patch(e.id, (x) => { x.threadKey = `z\u001b[2J\nDraft ${e.id} (draft), review code 0123456789abcdef`; });
  const { err } = await w.post(e.id);
  assert.ok(!err.includes('\u001b') && !/^Draft /m.test(err), JSON.stringify(err));
});

// Wrong implementation it catches: a thread record that cannot be written reported as a refused post, so nobody learns that
// the reply went out and the IT note did not.
test('a thread record that cannot be written never hides what was sent', async (t) => {
  const w = await world(t, { onPost: (call, n) => (n === 2 ? { error: 'is_archived' } : null) });
  const d = w.add();
  await w.approve(d.id);
  w.threads.appendAsker(d.threadKey, { ts: d.messageTs, user: 'U0ASKER', text: 'My printer is stuck.' });
  const dir = path.join(w.state, 'threads');
  const [file] = fs.readdirSync(dir).map((n) => path.join(dir, n));
  fs.writeFileSync(file, '{ not json');
  const r = await w.post(d.id);
  assert.equal(r.code, 2, r.err);
  assert.match(r.out, /^posted /);
  assert.match(r.err, /thread record was not written/);
  assert.match(r.err, /Slack refused the IT note/);
});

// Decision 28, the other order. Wrong implementation it catches: a clear that claims the hold it read a while ago and does
// not look again, after the first clear ended and a new post began: it removes the live post's hold.
test('a clear that comes late finds another hold and refuses: the live post keeps its hold and one reply is in the thread', async (t) => {
  let open;
  const gate = new Promise((r) => { open = r; });
  const w = await world(t, { onPost: (call, n) => (n === 1 ? 'lost' : call.body.thread_ts ? gate : null) });
  const d = w.add();
  await w.approve(d.id);
  assert.equal((await w.post(d.id)).code, 2);
  const late = new Outbox(w.state);
  const claim = late.claim.bind(late);
  let live;
  late.claim = (id, held) => {
    w.box.clearPost(id, 'tech-1', { attempt: '1' }); // the first person's clear begins and ends here
    live = w.box.lockPost(id); // and a new post begins
    return claim(id, held);
  };
  assert.throws(() => late.clearPost(d.id, 'tech-2', { attempt: '1' }), /a moment ago/);
  assert.equal(w.box.lockText(d.id), live.text, 'the live post still holds the draft');
  live();
  open();
  assert.equal((await w.post(d.id)).code, 0);
  assert.equal(w.replies().length, 1);
});

// Wrong implementation it catches: a claim file that goes away while it is read taken as a dead one, so two people hold the
// claim on one lock, and the first to end removes the other's.
test('of three people at one hold only one has the claim, whatever goes away in between', async (t) => {
  const w = await world(t);
  const d = w.add();
  const free = w.box.claim(d.id, 'held');
  const read = fs.readFileSync;
  let once = false;
  let second;
  fs.readFileSync = (file, ...rest) => { if (!once && /\.posting\.[0-9a-f]{16}\.0$/.test(String(file))) { once = true; free(); } return read(file, ...rest); };
  try { second = w.box.claim(d.id, 'held'); } finally { fs.readFileSync = read; }
  assert.ok(once);
  assert.throws(() => w.box.claim(d.id, 'held'), /another person is clearing/);
  second();
  w.box.claim(d.id, 'held')();
});

// Wrong implementation it catches: an old posted draft, which has no record of its messages, cleared with a crash after the
// work was done.
test('a posted draft from before this version whose lock stayed is cleared in plain words', async (t) => {
  const w = await world(t);
  const d = w.add();
  w.patch(d.id, (x) => { delete x.revision; x.status = 'posted'; });
  fs.rmSync(w.box.log.file);
  fs.writeFileSync(w.box.lockFile(d.id), 'cut\n');
  const r = await w.run(['clear', d.id, '--by', 'tech-1']);
  assert.equal(r.code, 0, r.err);
  assert.doesNotMatch(r.out, /post it again|undefined/);
});

// The guards the review could take out with every test still green. Wrong implementations it catches: no look at the draft
// between the reply and the note; a restored copy whose reply is in the log edited, approved or rejected; timings written
// without the lock; and a record written to the draft before the log.
test('the guards around a post hold: the note is checked again, a sent reply is not changed, timings wait, the log comes first', async (t) => {
  let answer;
  const w = await world(t, { onPost: (call, n) => (n === 1 ? new Promise((r) => { answer = r; }) : null) });
  const d = w.add();
  const old = w.backup(); // from before the approval, so only the sent reply stands in the way of a change
  await w.approve(d.id);
  const posting = w.post(d.id);
  await until(() => Boolean(answer), 'the reply');
  w.patch(d.id, (x) => { x.itNote = 'A note nobody read.'; });
  assert.throws(() => w.box.setTimings(d.id, { seconds: { total: 9 } }), /timings/);
  assert.equal(w.box.get(d.id).timings, undefined);
  answer();
  const r = await posting;
  assert.equal(r.code, 2, r.out);
  assert.equal(w.notes().length, 0, 'a note nobody read is not sent');
  w.restore(old, { log: true });
  const code = await w.codeOf(d.id);
  for (const args of [['edit', d.id, '--reply', w.write('x.txt', 'x'), '--code', code], ['approve', d.id, '--code', code], ['reject', d.id]]) assert.match((await w.run([...args, '--by', 'tech-2'])).err, /reply of draft .* is in Slack already/, args[0]);

  const e = w.add();
  await w.approve(e.id);
  const box = new Outbox(w.state);
  const append = box.log.append.bind(box.log);
  const inDraft = [];
  box.log.append = (rec) => { inDraft.push(((w.box.get(e.id).delivery || {}).reply || {}).state); append(rec); };
  const hold = box.lockPost(e.id);
  box.record(e.id, hold, 'reply', { state: 'sending', channel: 'C0HELPA' }, { code: reviewCode(w.box.get(e.id), w.customer()), customer: w.customer() });
  assert.deepEqual([inDraft, w.box.get(e.id).delivery.reply.state], [[undefined], 'sending'], 'the log first, then the draft');
});

// ── Found by the second review of package 1 ─────────────────────────────────────────────────────

// Wrong implementation it catches: an approval of an old draft that leaves it without a numbered revision, so a backup made
// after it, restored without the send log, reads as a folder this version never wrote to, and both messages go out again.
test('a draft from before this version, approved, backed up, posted and restored without its log is not sent again', async (t) => {
  const w = await world(t);
  const d = w.add();
  w.patch(d.id, (x) => { delete x.revision; });
  fs.rmSync(w.box.log.file);
  assert.equal((await w.approve(d.id)).code, 0);
  const old = w.backup();
  assert.equal((await w.post(d.id)).code, 0);
  w.restore(old);
  const again = await w.post(d.id);
  assert.equal(again.code, 1, 'sent a second time');
  assert.match(again.err, /review restored/);
  assert.deepEqual([w.replies().length, w.notes().length], [1, 1]);
});

// Wrong implementation it catches: a restore that sends the person to the IT channel of the backup's old approval alone, when
// the note went out after the IT channel was changed: it is truly not there, so the true answer sends it twice.
test('after a restore, the IT note is looked for in the channel the config names now and in the one the old approval named', async (t) => {
  const w = await world(t);
  const d = w.add();
  await w.approve(d.id);
  const old = w.backup();
  w.configure({ itChannel: 'C0ITNEW' });
  assert.equal((await w.approve(d.id)).code, 0);
  assert.equal((await w.post(d.id)).code, 0);
  w.restore(old);
  const said = await w.run(['restored', '--by', 'tech-1']);
  const line = said.out.split('\n').find((l) => l.includes('--message note'));
  assert.match(line, /C0ITNEW/);
  assert.match(line, /C0ITA/, 'the old one too: nothing says which of the two it was');
  const [note] = w.notes();
  const other = await say(w, d.id, 'note', 'found', '--ts', `https://slack.example.com/archives/C0HELPB/p${note.ts.replace('.', '')}`);
  assert.equal(other.code, 1, 'a channel it never went to');
  assert.match(other.err, /C0ITNEW/);
  const found = await say(w, d.id, 'note', 'found', '--ts', `https://slack.example.com/archives/C0ITNEW/p${note.ts.replace('.', '')}`);
  assert.equal(found.code, 0, found.err);
  assert.equal(w.box.get(d.id).delivery.note.channel, 'C0ITNEW');
  w.restore(old);
  await w.run(['restored', '--by', 'tech-1']);
  const before = await say(w, d.id, 'note', 'found', '--ts', 'https://slack.example.com/archives/C0ITA/p1900000009000001');
  assert.equal(before.code, 0, before.err);
  assert.equal(w.box.get(d.id).delivery.note.channel, 'C0ITA');
});

// Wrong implementation it catches: a restore that counts attempts up from what the backup knows, so with the log lost it is
// attempt 1 again, and what a person saw of the real attempt 1 settles the hold.
test('a restore names an attempt that no look made before it can name, with the log lost too', async (t) => {
  const w = await world(t, { onPost: (call, n) => (n === 1 ? 'lost' : null) });
  const d = w.add();
  await w.approve(d.id);
  const old = w.backup();
  assert.equal((await w.post(d.id)).code, 2, 'attempt 1: tech-1 looks, and it is not there');
  assert.equal((await w.run(['clear', d.id, '--by', 'tech-2'])).code, 0);
  assert.equal((await w.post(d.id)).code, 0, 'attempt 2 is in Slack');
  w.restore(old);
  assert.equal((await w.run(['restored', '--by', 'tech-2'])).code, 0);
  for (const attempt of ['1', '2']) {
    const stale = await w.run(['reconcile', d.id, '--by', 'tech-1', '--message', 'reply', '--result', 'missing', '--attempt', attempt]);
    assert.equal(stale.code, 1, `the old look at attempt ${attempt} settled the hold`);
    assert.match(stale.err, /look again/i);
  }
});

// A post that ended between two of its writes, as a killed run leaves it: its process is gone and the draft's lock stayed.
async function cutPost(w, id, script) {
  const code = `const { Outbox } = require(${JSON.stringify(require.resolve('./outbox.js'))}); const box = new Outbox(${JSON.stringify(w.state)}); const id = ${JSON.stringify(id)};
    const customer = ${JSON.stringify(w.customer())}; const { reviewCode } = require(${JSON.stringify(require.resolve('./approval.js'))}); const hold = box.lockPost(id); const going = { code: reviewCode(box.get(id), customer), customer }; ${script}`;
  const c = spawn(process.execPath, ['-e', code], { stdio: 'ignore' });
  assert.equal(await new Promise((r) => c.on('exit', r)), 0);
}

// Wrong implementation it catches: one text for every cut post ("if the reply is there, reconcile; only if it is not there,
// clear"), when the record already says the reply is there: the command named first is refused, and the one that works is
// named for the opposite case; and a history that says a person looked in the thread when nobody had to.
test('a post cut once its reply was recorded as sent, or before anything was: the refusal names the command that works', async (t) => {
  const w = await world(t);
  const [sent, none] = [w.add(), w.add()];
  for (const d of [sent, none]) await w.approve(d.id);
  await cutPost(w, sent.id, "box.record(id, hold, 'reply', { state: 'sending', channel: 'C0HELPA' }, going); box.record(id, hold, 'reply', { state: 'sent', ts: '1900000001.000001' });");
  await cutPost(w, none.id, '');
  for (const [d, says] of [[sent, /reply is in Slack already \(message 1900000001\.000001\)/], [none, /nothing of it was sent/]]) {
    for (const said of [await w.post(d.id), await w.run(['edit', d.id, '--reply', w.write('x.txt', 'x'), '--by', 'tech-1', '--code', await w.codeOf(d.id)])]) {
      assert.equal(said.code, 1);
      assert.match(said.err, says);
      assert.match(said.err, new RegExp(`review clear ${d.id} --by <name>`));
      assert.doesNotMatch(said.err, /reconcile|only if/);
    }
  }
  const found = await say(w, sent.id, 'reply', 'found', '--ts', '1900000001.000001');
  assert.equal(found.code, 1);
  assert.match(found.err, new RegExp(`review clear ${sent.id} --by <name>`), 'and so does a look that was not needed');
  for (const d of [sent, none]) assert.equal((await w.run(['clear', d.id, '--by', 'tech-1'])).code, 0);
  assert.equal(w.box.get(none.id).history.at(-1).action, 'cleared a cut post that had sent nothing');
  for (const d of [sent, none]) assert.equal((await w.post(d.id)).code, 0);
  assert.deepEqual([w.replies().length, w.notes().length], [1, 2], 'the reply that was out is not sent again');
});

// Wrong implementation it catches: the mark after a post left to throw, so with a folder that cannot be written a person reads
// one file error and exit 1, and is never told that both messages are in Slack.
test('a draft that cannot be marked posted: the person is told what is in Slack, and nothing is sent again', async (t) => {
  const w = await world(t);
  const d = w.add();
  await w.approve(d.id);
  const real = Outbox.prototype.markPosted;
  Outbox.prototype.markPosted = () => { throw new Error('EPERM: operation not permitted, open outbox'); };
  let r;
  try { r = await w.post(d.id); } finally { Outbox.prototype.markPosted = real; }
  assert.equal(r.code, 2, r.err);
  assert.match(r.err, new RegExp(`reply of ${d.id} is in Slack, .*message ${w.replies()[0].ts}`));
  assert.match(r.err, new RegExp(`IT note is in C0ITA \\(message ${w.notes()[0].ts}`));
  assert.match(r.err, new RegExp(`review clear ${d.id} --by <name>`));
  // the review command's process has ended by the time a person reads this
  const gone = spawn(process.execPath, ['-e', ''], { stdio: 'ignore' });
  await new Promise((done) => gone.on('exit', done));
  fs.writeFileSync(w.box.lockFile(d.id), w.box.lockText(d.id).replace(/pid \d+/, `pid ${gone.pid}`));
  assert.equal((await w.post(d.id)).code, 1, 'held');
  assert.equal((await w.run(['clear', d.id, '--by', 'tech-1'])).code, 0);
  assert.equal(w.box.get(d.id).status, 'posted');
  assert.equal((await w.post(d.id)).code, 1);
  assert.deepEqual([w.replies().length, w.notes().length], [1, 1]);
});

// Wrong implementation it catches: the rule for a post cut before messages had records counting only an approved draft, so an
// auto post of that version, whose draft was never approved, reads as not sent.
test('an auto post cut before this version left a draft and its lock: a person can say the reply is there', async (t) => {
  const w = await world(t);
  const d = w.add();
  w.patch(d.id, (x) => { delete x.revision; });
  fs.rmSync(w.box.log.file);
  const gone = spawn(process.execPath, ['-e', ''], { stdio: 'ignore' });
  await new Promise((r) => gone.on('exit', r));
  fs.writeFileSync(w.box.lockFile(d.id), `2026-12-13T00:00:00.000Z pid ${gone.pid}\n`);
  const found = await say(w, d.id, 'reply', 'found', '--ts', '1900000001.000001');
  assert.equal(found.code, 0, found.err);
  assert.equal(w.box.get(d.id).status, 'posted');
});

// Wrong implementation it catches: a record written after a last line with no line break, which makes both unreadable, after
// the message it speaks of may have gone out.
test('a send log whose last line has no line break takes the next record on a line of its own', async (t) => {
  const w = await world(t);
  const [a, b] = [w.add(), w.add()];
  for (const d of [a, b]) await w.approve(d.id);
  assert.equal((await w.post(a.id)).code, 0);
  fs.writeFileSync(w.box.log.file, fs.readFileSync(w.box.log.file, 'utf8').trimEnd());
  assert.equal((await w.post(b.id)).code, 0);
  assert.equal(w.box.log.records().length, 8);
  assert.equal(w.replies().length, 2);
});

// Wrong implementation it catches: the channel of a post Slack refused taken for the one a person posted the note in by hand.
test('an IT note posted by hand after the IT channel changed is recorded with the link the person has', async (t) => {
  const w = await world(t, { onPost: (call, n) => (n === 2 ? { error: 'is_archived' } : null) });
  const d = w.add();
  await w.approve(d.id);
  assert.equal((await w.post(d.id)).code, 2);
  w.configure({ itChannel: 'C0ITNEW' });
  const found = await say(w, d.id, 'note', 'found', '--ts', 'https://slack.example.com/archives/C0ITNEW/p1900000009000001');
  assert.equal(found.code, 0, found.err);
  assert.equal(w.box.get(d.id).delivery.note.channel, 'C0ITNEW');
});

// Wrong implementation it catches: a clear that judged a hold somebody else settled a moment before, and still writes that
// its person looked and freed it.
test('a hold is settled once: a clear that finds it settled a moment ago says so and writes nothing', async (t) => {
  const w = await world(t, { onPost: (call, n) => (n === 1 ? 'lost' : null) });
  const d = w.add();
  await w.approve(d.id);
  assert.equal((await w.post(d.id)).code, 2);
  const late = new Outbox(w.state);
  const settle = late.settle.bind(late);
  late.settle = (...args) => {
    w.box.reconcile(d.id, 'tech-1', { message: 'reply', result: 'missing', attempt: '1' }); // the first person's word, meanwhile
    return settle(...args);
  };
  assert.throws(() => late.clearPost(d.id, 'tech-2', { attempt: '1' }), /a moment ago/);
  assert.deepEqual(w.box.get(d.id).history.filter((h) => h.by === 'tech-2'), []);
});

// Wrong implementation it catches: a guard that asks only whether the send log exists. (The test above that says a folder
// restored without its log stays shut passes with that guard too: its other steps keep it shut.)
test('a send log older than the folder is not whole: nothing is posted, cleared or reconciled until review restored', async (t) => {
  const w = await world(t, { onPost: (call, n) => (n === 3 ? 'lost' : null) });
  const [a, b, c] = [w.add(), w.add(), w.add()];
  for (const d of [a, b, c]) await w.approve(d.id);
  assert.equal((await w.post(a.id)).code, 0);
  const older = fs.readFileSync(w.box.log.file);
  assert.equal((await w.post(b.id)).code, 2);
  fs.writeFileSync(w.box.log.file, older);
  for (const said of [await w.post(c.id), await w.run(['clear', b.id, '--by', 'tech-1']), await say(w, b.id, 'reply', 'missing')]) {
    assert.equal(said.code, 1);
    assert.match(said.err, /review restored/);
  }
  assert.equal(w.replies().length, 1);
});

// Wrong implementation it catches: an approval of a left over IT note that takes changed texts with it, as the page's form
// can send them, so the stored reply is no longer the one in Slack.
test('an approval of a left over IT note takes no changed text', async (t) => {
  const w = await world(t, { onPost: (call, n) => (n === 2 ? { error: 'is_archived' } : null) });
  const d = w.add();
  await w.approve(d.id);
  assert.equal((await w.post(d.id)).code, 2);
  w.configure({ itChannel: 'C0ITB' });
  const code = await w.codeOf(d.id);
  for (const edits of [{ askerReply: 'Other words.' }, { itNote: 'Another note.' }]) assert.throws(() => w.box.approve(d.id, 'tech-1', { code, customer: w.customer(), edits }), /texts stay as they are/);
  assert.deepEqual([w.box.get(d.id).askerReply, w.box.get(d.id).itNote], [REPLY, 'Mode: Fix card']);
});

// Wrong implementation it catches: every reply the review command writes into the thread record taken for one a person
// reviewed, so a later session is told that of an auto post.
test('an auto post that a person found in Slack is kept in the thread record as an auto post', async (t) => {
  const w = await world(t);
  const [auto, person] = [w.add(), w.add()];
  await w.approve(person.id);
  for (const [d, by] of [[auto, ", auto: true"], [person, '']]) await cutPost(w, d.id, `box.record(id, hold, 'reply', { state: 'sending', channel: 'C0HELPA'${by} }, going); box.record(id, hold, 'reply', { state: 'unclear', why: 'socket hang up' });`);
  assert.equal((await say(w, auto.id, 'reply', 'found', '--ts', '1900000001.000001')).code, 0);
  assert.equal((await say(w, person.id, 'reply', 'found', '--ts', '1900000002.000001')).code, 0);
  assert.deepEqual([auto, person].map((d) => w.threads.get(d.threadKey).messages[0].user || null), ['auto-post', null]);
});

// Wrong implementation it catches: "no open draft waits for a look" printed beside the line that says one could not be held.
test('review restored says that nothing waits only when every open draft is held', async (t) => {
  const w = await world(t);
  const d = w.add();
  await w.approve(d.id);
  const live = w.box.lockPost(d.id);
  const said = await w.run(['restored', '--by', 'tech-1']);
  live();
  assert.equal(said.code, 2);
  assert.doesNotMatch(said.out, /no open draft waits/);
  assert.match(said.err, /not held/);
});

// ── Found by the third review of package 1 ──────────────────────────────────────────────────────

// A lock whose process has ended, as a person finds it once the run that kept it is gone.
async function deadLock(w, id, text = null) {
  const gone = spawn(process.execPath, ['-e', ''], { stdio: 'ignore' });
  await new Promise((r) => gone.on('exit', r));
  fs.writeFileSync(w.box.lockFile(id), text === null ? w.box.lockText(id).replace(/pid \d+/, `pid ${gone.pid}`) : text.replace('PID', gone.pid));
}
const linkTo = (channel, ts) => `https://slack.example.com/archives/${channel}/p${ts.replace('.', '')}`;

// Wrong implementation it catches: the channels known here given as all there are, after a restore without the log: the
// note went to one that nothing here names, so the true answer "it is not there" sends it twice, and its link is refused.
test('after a restore the IT note may be in a channel nothing here names: the person is told, and its link is taken', async (t) => {
  const w = await world(t);
  const d = w.add();
  const old = w.backup();
  await w.approve(d.id);
  assert.equal((await w.post(d.id)).code, 0);
  w.configure({ itChannel: 'C0ITNEW' });
  w.restore(old);
  const line = (await w.run(['restored', '--by', 'tech-1'])).out.split('\n').find((l) => l.includes('--message note'));
  assert.match(line, /C0ITNEW, or any other IT channel this customer has had since the backup/);
  const found = await say(w, d.id, 'note', 'found', '--ts', linkTo('C0ITA', w.notes()[0].ts));
  assert.equal(found.code, 0, found.err);
  assert.equal(w.box.get(d.id).delivery.note.channel, 'C0ITA');
  w.restore(old);
  await w.run(['restored', '--by', 'tech-1']);
  assert.equal((await say(w, d.id, 'note', 'found', '--ts', w.notes()[0].ts)).code, 0);
  assert.equal(w.box.get(d.id).delivery.note.channel, undefined, 'an id alone does not say which channel');
  assert.equal(w.notes().length, 1);
});

// Wrong implementation it catches: show and the refusals naming the channel a note would go to now, when the attempt that is
// open went to another: the person looks in the wrong one, and the true answer sends the note twice.
test('a note that may be in Slack is looked for where its attempt went, whatever the config says since', async (t) => {
  const w = await world(t, { onPost: (call, n) => (n === 2 ? 'drop' : null) });
  const d = w.add();
  await w.approve(d.id);
  assert.equal((await w.post(d.id)).code, 2);
  w.configure({ itChannel: 'C0ITNEW' });
  assert.match((await w.run(['show', d.id])).out.replace(/\n {4}/g, ''), /IT note goes to channel C0ITNEW: may be in Slack in channel C0ITA from attempt 1/);
  assert.match((await w.approve(d.id)).err, /C0ITA/);
  const vague = await w.run(['reconcile', d.id, '--by', 'tech-1', '--message', 'note', '--result', 'missing', '--attempt', '9']);
  assert.match(vague.err, /C0ITA/);
  assert.equal((await say(w, d.id, 'note', 'found', '--ts', linkTo('C0ITA', w.notes()[0].ts))).code, 0);
  assert.match((await w.run(['show', d.id])).out.replace(/\n {4}/g, ''), /goes to channel C0ITNEW: sent in channel C0ITA/);
});

// Wrong implementation it catches: "nothing of it was sent" said wherever there is no record of the reply: of a draft the
// version before posted, of one whose old run may still be going, and of one whose IT note is there.
test('a cut post is said to have sent nothing only when the records show it', async (t) => {
  const w = await world(t);
  const half = w.add();
  await w.approve(half.id);
  const backup = w.backup();
  w.restore(backup);
  assert.equal((await w.run(['restored', '--by', 'tech-1'])).code, 0);
  assert.equal((await say(w, half.id, 'note', 'found', '--ts', linkTo('C0ITA', '1900000009.000001'))).code, 0);
  assert.equal((await say(w, half.id, 'reply', 'missing')).code, 0);
  assert.equal((await w.approve(half.id)).code, 0);
  await cutPost(w, half.id, '');
  const [posted, old] = [w.add(), w.add()];
  for (const [d, status] of [[posted, 'posted'], [old, 'approved']]) w.patch(d.id, (x) => { delete x.revision; delete x.delivery; delete x.approval; x.status = status; });
  await deadLock(w, posted.id, '2026-12-13T00:00:00.000Z pid PID\n');
  fs.writeFileSync(w.box.lockFile(old.id), `2026-12-13T00:00:00.000Z pid ${process.pid}\n`);
  for (const [d, says] of [[posted, /it was posted already/], [old, /look in its thread first/], [half, /its IT note is in Slack already \(message 1900000009\.000001\), its reply is not/]]) {
    const { err } = await w.post(d.id);
    assert.match(err, says);
    assert.doesNotMatch(err, /nothing of it was sent/);
  }
});

// Wrong implementation it catches: only the last write of a post guarded, so a folder that takes no write from Slack's first
// answer on gives the person one file error and exit 1, with the reply in Slack.
test('a folder that takes no write once the reply is out: the person is told the reply is in Slack, and what to run', async (t) => {
  const w = await world(t);
  const d = w.add();
  await w.approve(d.id);
  const real = fs.renameSync;
  fs.renameSync = (a, b) => { if (String(b).startsWith(w.box.dir) && w.replies().length) throw new Error('ENOSPC: no space left on device, rename'); return real(a, b); };
  let r;
  try { r = await w.post(d.id); } finally { fs.renameSync = real; }
  assert.equal(r.code, 2, r.err);
  assert.match(r.err, new RegExp(`reply of ${d.id} is in Slack, .*message ${w.replies()[0].ts}`));
  assert.match(r.err, new RegExp(`review clear ${d.id} --by <name>`));
  await deadLock(w, d.id);
  assert.equal((await w.run(['clear', d.id, '--by', 'tech-1'])).code, 0);
  assert.equal((await w.post(d.id)).code, 0, 'the note, which was never sent');
  assert.deepEqual([w.replies().length, w.notes().length], [1, 1]);
});

// Wrong implementation it catches: every note that did not go out called one that "may be there", when Slack refused it.
test('a mark that fails after Slack refused the IT note says that the note is not there', async (t) => {
  const w = await world(t, { onPost: (call, n) => (n === 2 ? { error: 'is_archived' } : null) });
  const d = w.add();
  await w.approve(d.id);
  const real = Outbox.prototype.markPosted;
  Outbox.prototype.markPosted = () => { throw new Error('EPERM'); };
  let r;
  try { r = await w.post(d.id); } finally { Outbox.prototype.markPosted = real; }
  assert.match(r.err, /its IT note is not in Slack \(.*is_archived/);
  assert.doesNotMatch(r.err, /may be there/);
});

// Wrong implementation it catches: a note posted by hand looked for in the channel of now alone, so one a person posted in
// the channel Slack had refused is refused with its true link, and the next post sends the note again.
test('an IT note posted by hand is taken from the channel of now and from the one it was meant for', async (t) => {
  const w = await world(t, { onPost: (call, n) => (n === 2 ? { error: 'is_archived' } : null) });
  const d = w.add();
  await w.approve(d.id);
  assert.equal((await w.post(d.id)).code, 2);
  w.configure({ itChannel: 'C0ITNEW' });
  const found = await say(w, d.id, 'note', 'found', '--ts', linkTo('C0ITA', '1900000009.000001'));
  assert.equal(found.code, 0, found.err);
  assert.equal(w.box.get(d.id).delivery.note.channel, 'C0ITA');
});

// Wrong implementation it catches: a refusal that names review clear whatever the reply's state is: refused itself when the
// reply still has to be looked for, and when there is nothing to free.
test('a look that was not needed names a command that works, or none', async (t) => {
  const w = await world(t, { onPost: (call, n) => (n === 1 ? 'lost' : null) });
  const [open, free] = [w.add(), w.add()];
  for (const d of [open, free]) await w.approve(d.id);
  assert.equal((await w.post(open.id)).code, 2);
  const note = await say(w, open.id, 'note', 'missing');
  assert.equal(note.code, 1);
  assert.match(note.err, new RegExp(`review clear ${open.id} --by <name> --attempt 1`));
  w.restore(w.backup());
  await w.run(['restored', '--by', 'tech-1']);
  assert.equal((await say(w, free.id, 'note', 'found', '--ts', linkTo('C0ITA', '1900000009.000001'))).code, 0);
  assert.equal((await say(w, free.id, 'reply', 'missing')).code, 0);
  const twice = await say(w, free.id, 'note', 'found', '--ts', linkTo('C0ITA', '1900000009.000001'));
  assert.equal(twice.code, 1);
  assert.doesNotMatch(twice.err, /review clear/);
});

// Wrong implementation it catches: the auto mark lost where a hold is made anew: at a restore, and for an auto post the
// version before left cut.
test('an auto post stays one through a restore, and when the version before left it cut', async (t) => {
  const w = await world(t);
  const [kept, old] = [w.add(), w.add()];
  await cutPost(w, kept.id, "box.record(id, hold, 'reply', { state: 'sending', channel: 'C0HELPA', auto: true }, going); box.record(id, hold, 'reply', { state: 'unclear', why: 'socket hang up' });");
  w.patch(old.id, (x) => { delete x.revision; });
  await deadLock(w, old.id, '2026-12-13T00:00:00.000Z pid PID\n');
  assert.equal((await say(w, old.id, 'reply', 'found', '--ts', '1900000002.000001')).code, 0);
  await w.run(['restored', '--by', 'tech-1']);
  assert.equal((await say(w, kept.id, 'reply', 'found', '--ts', '1900000001.000001')).code, 0);
  assert.deepEqual([kept, old].map((d) => w.threads.get(d.threadKey).messages[0].user), ['auto-post', 'auto-post']);
});
