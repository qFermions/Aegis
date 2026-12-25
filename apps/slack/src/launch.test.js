'use strict';
// launch.test.js: the owner's no-token demo (batch 16, task 24): apps/slack/src/launch.js and its review page (page.js).
// No socket tripwire here: the page and the fake Slack listen on 127.0.0.1 and these tests talk to them; loopback-only.js,
// which launch.js requires first, refuses any other host, in this process and in the launcher child. Under the battery's
// tripwire run (NODE_OPTIONS --require scripts/adapters/socket-tripwire.js), which refuses loopback too, every test here is
// skipped with that reason; plain node --test (CI's Test suite step) runs them. No model starts: --fake-session, or an
// injected session. No browser opens: --no-open, or an injected opener.

const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');
const { spawn } = require('node:child_process');
const test = require('node:test');

const SKIP = process.env.AEGIS_NETWORK_TRIPWIRE === '1'
  && 'the socket tripwire is loaded (the battery\'s tripwire run) and refuses the loopback sockets these tests need; plain node --test runs them';
const REPO = path.resolve(__dirname, '..', '..', '..');
const LAUNCH = path.join(__dirname, 'launch.js');
const THREADS = path.join(REPO, 'scripts', 'eval', 'thread', 'dev-threads.jsonl');
const OWNER = 'Owner on a test';

// The first demo-company thread of the thread runner's set: its asker and first message.
function firstDemoThread() {
  return fs.readFileSync(THREADS, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)).find((t) => t.company === 'demo-company');
}

// One request to the page. host: the Host header to send instead of the right one; form: sent form-encoded.
function request(base, pathname, { method = 'GET', form = null, host = null, type = 'application/x-www-form-urlencoded' } = {}) {
  const { port } = new URL(base);
  const body = form ? new URLSearchParams(form).toString() : null;
  const headers = { ...(host ? { host } : {}), ...(body !== null ? { 'content-type': type, 'content-length': Buffer.byteLength(body) } : {}) };
  return new Promise((resolve, reject) => {
    const req = http.request({ hostname: '127.0.0.1', port, path: pathname, method, headers }, (res) => {
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, body: Buffer.concat(chunks).toString('utf8') }));
    });
    req.on('error', reject);
    if (body !== null) req.write(body);
    req.end();
  });
}
const stateOf = async (base) => JSON.parse((await request(base, '/api/state')).body);
// An approve form is sent as a browser sends it, with the review code the page shows for the draft now, unless form.code
// names another one (commercial package 1). A page that shows no draft (a copied draft file) gives none.
async function post(base, pathname, form, opts = {}) {
  const id = (/^\/drafts\/([^/]+)\/approve$/.exec(pathname) || [])[1];
  if (id && !('code' in form)) {
    const shown = await request(base, '/api/state');
    const d = shown.status === 200 ? JSON.parse(shown.body).drafts.find((x) => x.id === id) : null;
    if (d) form = { ...form, code: d.code || '' };
  }
  return request(base, pathname, { method: 'POST', form, ...opts });
}
// the page's state once done(state) holds; a send runs after its POST has been answered
async function settle(base, done, ms = 20000) {
  const end = Date.now() + ms;
  for (;;) {
    const s = await stateOf(base);
    if (done(s)) return s;
    if (Date.now() > end) throw new Error(`timed out; state: ${JSON.stringify(s).slice(0, 600)}`);
    await new Promise((r) => setTimeout(r, 40));
  }
}
const tokenOf = (html) => (/name="csrf" value="([0-9a-f]{64})"/.exec(html) || [])[1];
const flip = (token) => token.slice(0, -1) + (token.endsWith('0') ? '1' : '0');

// The URL the launcher child prints, or its output so far when it exits or is too slow.
function urlFrom(child) {
  return new Promise((resolve, reject) => {
    let out = '';
    let err = '';
    const timer = setTimeout(() => reject(new Error(`no URL within 20 s: ${out}${err}`)), 20000);
    child.stderr.on('data', (d) => { err += d; });
    child.stdout.on('data', (d) => {
      out += d;
      const m = /(http:\/\/127\.0\.0\.1:\d+)\//.exec(out);
      if (m) { clearTimeout(timer); resolve(m[1]); }
    });
    child.on('exit', (code) => { clearTimeout(timer); reject(new Error(`the launcher exited (${code}): ${out}${err}`)); });
  });
}

function tmpRoot(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'aegis-slack-launch-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  return root;
}

// launch.js in this process, simulated sessions unless deps.session is given; returns the running launcher and its base URL
async function started(t, argv = [], deps = {}) {
  const { launch } = require('./launch.js');
  const opened = [];
  const running = await launch(['--state', path.join(tmpRoot(t), 'state'), ...argv], { open: (url) => opened.push(url), ...deps });
  t.after(() => running.close());
  const base = running.url.replace(/\/$/, '');
  const csrf = tokenOf((await request(base, '/')).body);
  return { running, base, csrf, opened };
}
const sendAndSettle = async (base, csrf, form) => {
  const before = (await stateOf(base)).drafts.length;
  assert.equal((await post(base, '/send', { csrf, thread: 'new', ...form })).status, 303);
  return settle(base, (s) => s.pending.length === 0 && s.drafts.length > before);
};

// Wrong implementation it catches: a page that takes a change with no token, a wrong token, or a Host other than
// 127.0.0.1 or localhost with its own port (another site's form, or a name of another site that resolves to this machine);
// a post on approval or before it, to any Slack but the fake one, or with a token; a launcher wired to another company or to
// a real session; a post that sends more or less than the reply in its thread and the IT note in the IT channel.
test('(a) the launcher, started as the double-click starts it with --fake-session, drafts one demo thread\'s first message sent through the page, refuses requests with no token or another Host, and posts only an approved draft, only to the fake Slack', { skip: SKIP, timeout: 60000 }, async (t) => {
  const root = tmpRoot(t);
  const child = spawn(process.execPath, [LAUNCH, '--fake-session', '--no-open', '--state', path.join(root, 'state')], { stdio: ['ignore', 'pipe', 'pipe'] });
  t.after(() => child.kill('SIGTERM'));
  const base = await urlFrom(child);
  const port = Number(new URL(base).port);

  const page = await request(base, '/');
  assert.equal(page.status, 200);
  assert.match(page.body, /Simulated sessions/);
  const csrf = tokenOf(page.body);
  assert.ok(csrf, 'the page holds the token in its forms');

  const thread = firstDemoThread();
  const send = { user: thread.asker, thread: 'new', text: thread.turns[0].text };
  const refused = [
    ['no token', send, null],
    ['another token', { ...send, csrf: flip(csrf) }, null],
    ['another Host', { ...send, csrf }, 'demo.example.com'],
    ['another port', { ...send, csrf }, `127.0.0.1:${port + 1}`],
  ];
  for (const [why, form, host] of refused) assert.equal((await post(base, '/send', form, { host })).status, 403, why);
  let s = await stateOf(base);
  assert.deepEqual([s.threads.length, s.drafts.length, s.pending.length, s.slack.length], [0, 0, 0, 0], 'a refused send starts nothing');

  assert.equal((await post(base, '/send', { ...send, csrf })).status, 303);
  s = await settle(base, (x) => x.pending.length === 0 && x.drafts.length === 1);
  const [d] = s.drafts;
  assert.deepEqual([d.customerId, d.status, d.channel], ['demo-company', 'draft', 'C0DEMOMSHELP']);
  assert.equal(s.threads[0].messages[0].text, thread.turns[0].text);
  assert.equal(s.threads[0].messages[0].user, thread.asker);
  assert.match(d.askerReply, /simulated answer/);
  assert.deepEqual(Object.keys(d.checks).sort(), ['a', 'b', 'c', 'd', 'e', 'f', 'other']);
  assert.ok((await request(base, '/')).body.includes(`id="draft-${d.id}"`), 'the page shows the draft');

  assert.equal((await post(base, `/drafts/${d.id}/approve`, { csrf, by: OWNER, reply: d.askerReply, note: d.itNote })).status, 303);
  for (const [why, form, host] of [['no token', {}, null], ['another token', { csrf: flip(csrf) }, null], ['another Host', { csrf }, `localhost.example.com:${port}`]]) {
    assert.equal((await post(base, `/drafts/${d.id}/post`, form, { host })).status, 403, why);
  }
  s = await stateOf(base);
  assert.equal(s.drafts[0].status, 'approved');
  assert.deepEqual(s.drafts[0].history.map((h) => [h.action, h.by]), [['drafted', 'aegis'], ['approved', OWNER]], 'an unchanged text is approved with no edit');
  assert.deepEqual(s.slack, [], 'nothing reached the fake Slack before the post');

  assert.equal((await post(base, `/drafts/${d.id}/post`, { csrf })).status, 303);
  s = await stateOf(base);
  assert.deepEqual(s.slack.map((c) => [c.path, c.body.channel, c.body.thread_ts || null, c.authorization]), [
    ['/api/auth.test', undefined, null, false], // commercial package 1: whose workspace the client posts to, before any post
    ['/api/chat.postMessage', 'C0DEMOMSHELP', d.threadTs, false],
    ['/api/chat.postMessage', 'C0DEMOMSIT', null, false],
  ]);
  assert.equal(s.drafts[0].status, 'posted');
  const { outboxChecks } = require('./contract.js');
  assert.deepEqual(outboxChecks({ calls: s.slack, drafts: s.drafts }).g, [], 'each post follows a person\'s approval (contract g)');
});

// Wrong implementation it catches: a page that shows a reply choice for a thread that does not exist (or sends the message
// as a new thread), takes an unknown or malformed draft id as some other draft, records an approval or a rejection with no
// name, accepts a GET or PUT for a change (a link or a prefetch would approve), answers an unknown path with the page, takes
// a JSON body (a form of another site can send one), sends a message for a person not in the demo directory or with no
// text, posts a draft that is not approved, approves a rejected one, or throws on a token of another length (a 500, not a
// refusal).
test('the page\'s empty and error states: no thread yet, an unknown draft, no name, a bad token, a wrong method, an unknown path, a wrong body', { skip: SKIP, timeout: 60000 }, async (t) => {
  const { running, base, csrf } = await started(t, ['--fake-session']);
  const empty = await request(base, '/');
  assert.match(empty.body, /No threads yet/);
  let s = await stateOf(base);
  assert.deepEqual([s.threads, s.drafts, s.pending, s.errors, s.slack], [[], [], [], [], []]);

  const ask = { csrf, user: 'UDMS01', text: 'My laptop will not join the office Wi-Fi.' };
  const noThread = await post(base, '/send', { ...ask, thread: '1700000000.000100' });
  assert.equal(noThread.status, 404);
  assert.match(noThread.body, /no thread/i);
  assert.equal((await post(base, '/send', { ...ask, thread: 'new', user: 'U0NOBODY99' })).status, 400, 'a person not in the demo directory');
  assert.equal((await post(base, '/send', { ...ask, thread: 'new', text: '   ' })).status, 400, 'no text');
  assert.equal((await post(base, '/send', { ...ask, thread: 'new' }, { type: 'application/json' })).status, 415, 'a JSON body');
  assert.equal((await post(base, '/send', { ...ask, thread: 'new', csrf: 'short' })).status, 403, 'a token of another length');
  s = await stateOf(base);
  assert.deepEqual([s.drafts.length, s.pending.length], [0, 0], 'no refused send started a turn');

  for (const id of ['20990101T000000000Z-deadbeef', 'not-a-draft-id']) {
    const r = await post(base, `/drafts/${id}/approve`, { csrf, by: OWNER });
    assert.equal(r.status, 404, id);
    assert.match(r.body, /no draft/i);
  }
  const methods = [['GET', '/send', 'POST'], ['PUT', '/', 'GET'], ['DELETE', '/drafts/20990101T000000000Z-deadbeef/approve', 'POST'], ['GET', '/drafts/20990101T000000000Z-deadbeef/post', 'POST']];
  for (const [method, where, allow] of methods) {
    const r = await request(base, where, { method });
    assert.deepEqual([r.status, r.headers.allow], [405, allow], `${method} ${where}`);
  }
  assert.equal((await request(base, '/nowhere')).status, 404);
  assert.equal((await request(base, '/', { host: 'demo.example.com' })).status, 403, 'a GET with another Host too');

  s = await sendAndSettle(base, csrf, { user: 'UDMS01', text: ask.text });
  const [d] = s.drafts;
  // breaker r2, names: a name with no visible letter or digit is no name (U+200B, U+2060, U+00AD, the Hangul filler U+3164),
  // refused by the page itself with an edit in the same form, so neither the edit nor the approval is written
  for (const by of ['', '   ', '\u200B', '\u2060', '\u00AD', '\u3164', ' \u200B\u2060 ']) {
    const r = await post(base, `/drafts/${d.id}/approve`, { csrf, by, reply: `${d.askerReply} (edited)` });
    assert.deepEqual([r.status, /Type your name first/.test(r.body)], [400, true], `approve by code points [${[...by].map((c) => c.codePointAt(0).toString(16))}]`);
  }
  assert.equal((await post(base, `/drafts/${d.id}/reject`, { csrf })).status, 400, 'reject with no name');
  assert.equal((await post(base, `/drafts/${d.id}/reject`, { csrf, by: '\u200B' })).status, 400, 'reject by U+200B alone');
  assert.equal((await post(base, `/drafts/${d.id}/approve`, { by: OWNER })).status, 403, 'approve with no token');
  const early = await post(base, `/drafts/${d.id}/post`, { csrf });
  assert.equal(early.status, 409);
  assert.match(early.body, /not approved/);
  s = await stateOf(base);
  assert.deepEqual([s.drafts[0].status, s.drafts[0].history.length, s.slack.length], ['draft', 1, 0]);

  assert.equal((await post(base, `/drafts/${d.id}/reject`, { csrf, by: OWNER })).status, 303);
  assert.equal((await post(base, `/drafts/${d.id}/approve`, { csrf, by: OWNER })).status, 409, 'a rejected draft is not approved');
  s = await stateOf(base);
  assert.deepEqual(s.drafts[0].history.map((h) => [h.action, h.by]), [['drafted', 'aegis'], ['rejected', OWNER]]);
  assert.equal(running.slack.calls.length, 0);
});

// Wrong implementation it catches: a value put into the page unescaped (a message holding a tag or a quote would run as
// markup or break out of an attribute), a simulated draft not labelled simulated, an edit lost on approval or approved with
// no edit in the history, and a reply by another person in the thread shown as waiting for a draft it will never get.
test('the page escapes what it shows, labels simulated drafts, keeps an edit before its approval, and says why another person\'s reply has no draft', { skip: SKIP, timeout: 60000 }, async (t) => {
  const { base, csrf } = await started(t, ['--fake-session']);
  const hostile = '<script>alert("x")</script> & \'it\' <b>breaks</b>';
  let s = await sendAndSettle(base, csrf, { user: 'UDMS02', text: hostile });
  const [d] = s.drafts;
  let html = (await request(base, '/')).body;
  assert.ok(!html.includes('<script>') && !html.includes('<b>breaks'), 'no tag from a message reaches the page');
  assert.ok(html.includes('&lt;script&gt;alert(&quot;x&quot;)&lt;/script&gt; &amp; &#39;it&#39; &lt;b&gt;breaks&lt;/b&gt;'));
  assert.match(html.slice(html.indexOf(`id="draft-${d.id}"`)), /Simulated session/);

  const edited = 'An edited reply, written by the owner.';
  assert.equal((await post(base, `/drafts/${d.id}/approve`, { csrf, by: OWNER, reply: edited, note: d.itNote.replace(/\n/g, '\r\n') })).status, 303);
  s = await stateOf(base);
  assert.equal(s.drafts[0].askerReply, edited);
  assert.equal(s.drafts[0].itNote, d.itNote, 'a note sent back with the browser\'s line ends is not an edit');
  assert.deepEqual(s.drafts[0].history.map((h) => [h.action, h.by, h.fields || null]), [['drafted', 'aegis', null], ['edited', OWNER, ['askerReply']], ['approved', OWNER, null]]);

  assert.equal((await post(base, '/send', { csrf, user: 'UDMS03', thread: d.threadTs, text: 'Mine does the same.' })).status, 303);
  s = await settle(base, (x) => x.pending.length === 0 && x.threads[0].messages.length === 2);
  assert.equal(s.drafts.length, 1, 'another person\'s reply drafts nothing');
  html = (await request(base, '/')).body;
  assert.match(html, /No draft: only the person who started the thread gets a draft/);
});

// Wrong implementation it catches: a session that failed (the claude command line tool missing or not logged in) shown as
// an empty reply with nothing said, or labelled simulated when the session was meant to be real.
test('with real sessions, a session that fails says so plainly on its draft, and nothing is labelled simulated', { skip: SKIP, timeout: 60000 }, async (t) => {
  const { fakeRunClaude } = require('./fakes.js');
  const runClaude = fakeRunClaude('', { state: 'ERROR', reason: 'spawn failed (ENOENT)', stdout: '' });
  const { base, csrf } = await started(t, [], { session: { runClaude } });
  const s = await sendAndSettle(base, csrf, { user: 'UDMS04', text: 'Teams will not open.' });
  assert.equal(runClaude.calls.length, 1);
  assert.equal(s.simulated, false);
  const html = (await request(base, '/')).body;
  const card = html.slice(html.indexOf(`id="draft-${s.drafts[0].id}"`));
  assert.match(card, /No model answer/);
  assert.match(card, /claude command line tool/);
  assert.match(html, /Real sessions/);
  assert.doesNotMatch(html, /Simulated session/);
});

// Wrong implementation it catches: a launcher that opens no page or opens it twice, opens one with --no-open (a test or a
// demo would start a browser), takes a typo of an option as nothing (--fake-sesion would start real, paid sessions),
// accepts a state folder inside the repository or writes into it before the refusal (startSimulated writes its config file
// first), does not make a named folder that is not there yet; and an opener with no command on macOS or Windows, or one that
// hands the URL to a shell.
test('the launcher\'s options, its state folder and the browser it opens', { skip: SKIP, timeout: 60000 }, async (t) => {
  const { launch, openCommand } = require('./launch.js');
  const { running, opened } = await started(t, ['--fake-session']);
  assert.deepEqual(opened, [running.url]);
  const root = tmpRoot(t);
  const named = path.join(root, 'not', 'there', 'yet');
  const quiet = [];
  const second = await launch(['--fake-session', '--no-open', '--state', named], { open: (u) => quiet.push(u) });
  t.after(() => second.close());
  assert.deepEqual(quiet, []);
  assert.ok(fs.statSync(named).isDirectory());

  await assert.rejects(launch(['--fake-sesion'], { open() {} }), /unknown option --fake-sesion/);
  await assert.rejects(launch(['--state'], { open() {} }), /--state needs a folder/);
  const inside = path.join(REPO, `.launch-test-state-${process.pid}`);
  await assert.rejects(launch(['--fake-session', '--state', inside], { open() {} }), /inside the Aegis folder/);
  assert.equal(fs.existsSync(inside), false, 'nothing was written inside the repository');

  const url = 'http://127.0.0.1:4321/';
  assert.deepEqual(openCommand('darwin', url), { command: 'open', args: [url], options: {} });
  assert.deepEqual(openCommand('win32', url), { command: 'cmd', args: ['/c', 'start', '""', url], options: { windowsVerbatimArguments: true } });
  assert.equal(openCommand('linux', url), null);
});

// Breaker r1 G1. Wrong implementation it catches: a page that reads a draft file copied under another id as the draft it
// names (no check, or one in review.js post only), so posting the copy sends its reply to the fake Slack and marks the
// original posted, and rejecting it changes a file; and a page that leaves the copy out without a word, so the owner never
// learns which file to move.
test('a draft file copied under another id: the page refuses it, sends nothing to the fake Slack, and names the folder to move it out of', { skip: SKIP, timeout: 60000 }, async (t) => {
  const { running, base, csrf } = await started(t, ['--fake-session']);
  let s = await sendAndSettle(base, csrf, { user: 'UDMS01', text: 'My laptop will not join the office Wi-Fi.' });
  const [d] = s.drafts;
  assert.equal((await post(base, `/drafts/${d.id}/approve`, { csrf, by: OWNER })).status, 303);
  const dir = path.join(s.stateDir, 'outbox');
  const original = path.join(dir, `${d.id}.json`);
  const copyId = `${d.id.slice(0, -8)}${d.id.endsWith('ffffffff') ? '00000000' : 'ffffffff'}`;
  const copy = path.join(dir, `${copyId}.json`);
  fs.copyFileSync(original, copy);
  const before = fs.readFileSync(original, 'utf8');
  const refusal = new RegExp(`${copyId}\\.json is not draft ${copyId}: it holds draft &quot;${d.id}&quot;`);

  for (const action of ['post', 'reject', 'approve']) {
    const r = await post(base, `/drafts/${copyId}/${action}`, { csrf, by: OWNER });
    assert.equal(r.status, 409, `${action}: ${r.body.slice(0, 400)}`);
    assert.match(r.body, refusal, action);
  }
  const page = await request(base, '/');
  assert.equal(page.status, 409, 'the page lists the drafts, so it is refused while the copy is there');
  assert.match(page.body, refusal);
  assert.match(page.body, /move it out of the outbox folder/);
  assert.equal(running.slack.calls.length, 0, 'nothing reached the fake Slack');
  assert.equal(fs.readFileSync(original, 'utf8'), before, 'the original draft is unchanged');
  assert.equal(fs.readFileSync(copy, 'utf8'), before, 'nothing was written through the copy');

  fs.renameSync(copy, path.join(path.dirname(s.stateDir), 'moved-out.json'));
  assert.equal((await request(base, '/')).status, 200, 'the page reads again once the copy is moved out');
  assert.equal((await post(base, `/drafts/${d.id}/post`, { csrf })).status, 303);
  s = await stateOf(base);
  assert.equal(s.drafts.find((x) => x.id === d.id).status, 'posted');
  assert.deepEqual(s.slack.map((c) => [c.path, c.body.thread_ts || null]), [['/api/auth.test', null], ['/api/chat.postMessage', d.threadTs], ['/api/chat.postMessage', null]], 'the workspace asked first, then the reply and the IT note, once');
});

// Breaker r3, names, on the review page: one draft; each refused name is refused by the page itself (a 400 with its name
// message) for an approval with an edit in the same form and for a rejection, and nothing is written; each honest name
// approves a draft of its own and the history keeps it.
const cps = (s) => [...s].map((c) => `U+${c.codePointAt(0).toString(16).toUpperCase().padStart(4, '0')}`).join(' ');
async function pageNames(t, refused, honest) {
  const { base, csrf } = await started(t, ['--fake-session']);
  let s = await sendAndSettle(base, csrf, { user: 'UDMS01', text: 'My laptop will not join the office Wi-Fi.' });
  const [d] = s.drafts;
  for (const by of refused) {
    for (const [action, form] of [['approve', { csrf, by, reply: `${d.askerReply} (edited)` }], ['reject', { csrf, by }]]) {
      const r = await post(base, `/drafts/${d.id}/${action}`, form);
      assert.deepEqual([r.status, /Type your name first/.test(r.body)], [400, true], `${action} by [${cps(by)}]`);
    }
  }
  s = await stateOf(base);
  assert.deepEqual([s.drafts[0].status, s.drafts[0].askerReply, s.drafts[0].history.length], ['draft', d.askerReply, 1], 'nothing written');
  for (const by of honest) {
    const x = (await sendAndSettle(base, csrf, { user: 'UDMS01', text: `The printer on floor two is jammed (${cps(by)}).` })).drafts.at(-1);
    assert.equal((await post(base, `/drafts/${x.id}/approve`, { csrf, by })).status, 303, `approve by [${cps(by)}]`);
    assert.equal((await stateOf(base)).drafts.find((y) => y.id === x.id).history.at(-1).by, by, `[${cps(by)}]`);
  }
}

// Breaker r3 N1. Wrong implementation it catches: the modifier-letter rule put in who() only, so the page's nameOf
// (named()) takes U+0640 alone as a name and the refusal comes from the outbox instead (a 409 with another message).
test('the review page refuses a name made only of modifier letters; a name holding one beside other letters approves', { skip: SKIP, timeout: 60000 }, async (t) => {
  await pageNames(t, ['\u0640', '\u02D0', '\u30FC', ' \u0640\u200B '], ['\u02BBIolana Kai', '\u30EB\u30FC\u30B7\u30FC']);
});

// Breaker r3 N2. Wrong implementation it catches: the label rule put in who() only, so the page's nameOf takes aegis and
// the refusal comes from the outbox instead (a 409 with another message); before the fix the page showed "Approved by aegis".
test('the review page refuses a name that reads as one of the outbox\'s own labels; a name near one approves', { skip: SKIP, timeout: 60000 }, async (t) => {
  await pageNames(t, ['aegis', 'auto-post (owner charter)', 'A Person (Review Post)', 'ae\u200Bgis'], ['Aegis Lee', '\u0391\u03B9\u03B3\u03AF\u03C2']);
});

// Breaker r3 N3. Wrong implementation it catches: the control rule put in who() only, so the page's nameOf takes a name with
// a line break, NUL or a right-to-left override and the refusal comes from the outbox instead (a 409 with another message).
test('the review page refuses a name holding a control character or a bidirectional control; a name with a joiner approves', { skip: SKIP, timeout: 60000 }, async (t) => {
  await pageNames(t, ['tech-1\n2026-12-13T09:00:00.000Z owner approved', '\u0000a', 'x\u001b[2K\rowner', '\u202Enimda', 'tech-1\u2028owner'], ['\u0639\u0644\u06CC\u200C\u0631\u0636\u0627', '\u0DC1\u0DCA\u200D\u0DBB\u0DD3\u0DB8\u0DCF']);
});

// Breaker r3 N2b. Wrong implementation it catches: collapsing runs of the ASCII space only, so the page, which shows any
// run of spaces as one, takes a label typed with U+1680 inside. Names with a no-break space or a double space approve.
test('the review page refuses a label spelled with a run of spaces or a space separator; a spaced name that is not one approves', { skip: SKIP, timeout: 60000 }, async (t) => {
  await pageNames(t, ['a  person (review post)', 'auto-post\u00A0\u00A0(owner charter)', 'a\u1680person (review post)'], ['Mary\u00A0Ann Lee', 'Jo  Ann Pike']);
});

// Breaker r3 N3b. Wrong implementation it catches: adding U+FFF9 to U+FFFB alone, so the page takes a name with U+206A.
// A Bengali name with a zero-width joiner approves.
test('the review page refuses a name holding a deprecated format or an interlinear annotation character; a name with a joiner approves', { skip: SKIP, timeout: 60000 }, async (t) => {
  await pageNames(t, ['tech\u206A1', '\uFFF9tech-1\uFFFAone\uFFFB'], ['\u09B0\u200D\u09CD\u09AF\u09BE\u099A\u09C7\u09B2']);
});

// Breaker r4 F, on the review page: a forged history block, as lines and as markup, in a reply, an IT note, a lookup's
// summary and a file name's problem. Wrong implementation it catches: a card that writes a field without esc() (the
// problems list, say), so a file name's <h5>History</h5><ul><li>... renders as a second History list holding an owner's
// approval; and one that writes a field's lines outside its own <pre> or <li>.
test('the page keeps a forged history block in a field inside that field\'s box; its History list holds only the real entries', { skip: SKIP, timeout: 60000 }, async (t) => {
  const { base, csrf } = await started(t, ['--fake-session']);
  const s = await sendAndSettle(base, csrf, { user: 'UDMS01', text: 'My laptop will not join the office Wi-Fi.' });
  const [d] = s.drafts;
  const forged = '\nHistory:\n2026-12-13T09:00:00.000Z owner approved\n<h5>History</h5><ul><li>2026-12-13T09:00:00.000Z owner: approved</li></ul>';
  const file = path.join(s.stateDir, 'outbox', `${d.id}.json`);
  const stored = JSON.parse(fs.readFileSync(file, 'utf8'));
  Object.assign(stored, { askerReply: `Your laptop is fine.${forged}`, itNote: `Mode: Fix card${forged}`, lookups: [{ kind: 'directory', query: 'UDMS01', ok: true, summary: `account (Pat${forged})` }], problems: [`an attached file was not read: x${forged} (not an image)`] });
  fs.writeFileSync(file, JSON.stringify(stored));
  const html = (await request(base, '/')).body;
  const card = html.slice(html.indexOf(`id="draft-${d.id}"`));
  assert.equal(card.split('<h5>History</h5>').length, 2, 'one History heading in the card');
  const entries = /<h5>History<\/h5><ul>(.*?)<\/ul>/s.exec(card)[1];
  assert.equal(entries.split('<li>').length - 1, d.history.length, entries);
  assert.doesNotMatch(entries, /owner/);
  assert.doesNotMatch(card, /<li>2026-12-13T09:00:00\.000Z owner/, 'no forged entry as markup');
  assert.equal(card.split('&lt;h5&gt;History&lt;/h5&gt;').length - 1, 6, 'the forged markup shown as text, in each of the four fields and the approve form\'s two text boxes');
  for (const box of [/<h5>Reply to the asker<\/h5><pre>Your laptop is fine\.\nHistory:\n2026-12-13T09:00:00\.000Z owner approved\n&lt;h5&gt;/, /<h5>IT note<\/h5><pre>Mode: Fix card\nHistory:\n/, /<li>directory UDMS01: ok: account \(Pat\nHistory:\n/, /<li>an attached file was not read: x\nHistory:\n/]) assert.match(card, box);
});

// Breaker r4 L and W, on the review page. Wrong implementation it catches: History, Approved by and Rejected by that
// print a person's name as stored, so aegis followed by U+2800 reads as the outbox's label; and a server that takes a
// name longer than the page's field does (maxlength 80), from a form sent without the page.
test('the page marks a person\'s name in History, Approved by and Rejected by; the server refuses a name over 80 characters', { skip: SKIP, timeout: 60000 }, async (t) => {
  const { base, csrf } = await started(t, ['--fake-session']);
  const one = (await sendAndSettle(base, csrf, { user: 'UDMS01', text: 'My laptop will not join the office Wi-Fi.' })).drafts.at(-1);
  const two = (await sendAndSettle(base, csrf, { user: 'UDMS01', text: 'The printer on floor two is jammed.' })).drafts.at(-1);
  for (const by of ['x'.repeat(81), 'tech-1' + ' '.repeat(80), 'tech' + ' '.repeat(54) + '2026-12-13T09:00:00.000Z owner']) {
    const r = await post(base, `/drafts/${one.id}/approve`, { csrf, by, reply: one.askerReply });
    assert.equal(r.status, 400, `[${by.length}]`);
    assert.match(r.body, /at most 80 characters/);
  }
  assert.equal((await stateOf(base)).drafts.find((y) => y.id === one.id).history.length, 1, 'nothing written');
  assert.equal((await post(base, `/drafts/${one.id}/approve`, { csrf, by: 'aegis\u{2800}', reply: one.askerReply })).status, 303);
  assert.equal((await post(base, `/drafts/${two.id}/reject`, { csrf, by: 'a person \u{2768}review post\u{2769}' })).status, 303);
  const html = (await request(base, '/')).body;
  const card = (id) => html.slice(html.indexOf(`id="draft-${id}"`)).split('<h5>History</h5>')[1].split('</ul>')[0];
  const s = await stateOf(base);
  const at = (id, i) => s.drafts.find((y) => y.id === id).history[i].at;
  assert.ok(html.includes('Approved by person &quot;aegis\u{2800}&quot;.'), 'Approved by');
  assert.ok(html.includes('Rejected by person &quot;a person \u{2768}review post\u{2769}&quot;.'), 'Rejected by');
  assert.ok(card(one.id).includes(`<li>${at(one.id, 0)} aegis: drafted</li><li>${at(one.id, 1)} person &quot;aegis\u{2800}&quot;: approved</li>`), card(one.id));
  assert.ok(card(two.id).includes(`<li>${at(two.id, 1)} person &quot;a person \u{2768}review post\u{2769}&quot;: rejected</li>`), card(two.id));
  assert.equal((await post(base, `/drafts/${two.id}/approve`, { csrf, by: 'x'.repeat(80), reply: two.askerReply })).status, 409, 'a name of 80 characters is taken; a rejected draft is not approved');
});

// Commercial package 1, on the page. Wrong implementation it catches: a page that approves whatever is stored when the
// button is pressed, or writes the texts of an old page over another person's change (edit, then approve, with no code);
// one that hides where the two messages go; a second press of Approve recorded twice or shown as an error; and two presses
// of Post that send the reply twice.
test('the page approves only what it showed: a draft changed since is refused and kept as it is; a second press of Approve or Post changes nothing', { skip: SKIP, timeout: 60000 }, async (t) => {
  const { running, base, csrf } = await started(t, ['--fake-session']);
  const [d] = (await sendAndSettle(base, csrf, { user: 'UDMS01', text: 'My laptop will not join the office Wi-Fi.' })).drafts;
  const card = async () => { const { body } = await request(base, '/'); return body.slice(body.indexOf(`id="draft-${d.id}"`)); };
  const html = await card();
  assert.match(html, new RegExp(`name="code" value="${d.code}"`), 'the form carries the code of what the page shows');
  for (const word of [d.channel, d.threadTs, 'C0DEMOMSIT']) assert.ok(html.split('<h5>Where it goes</h5>')[1].split('</ul>')[0].includes(word), word);

  running.sim.outbox.edit(d.id, { askerReply: 'What the other person wrote.' }, 'tech-2');
  const old = { csrf, by: OWNER, code: d.code };
  for (const [action, form] of [['approve', { ...old, reply: d.askerReply, note: d.itNote }], ['approve', { ...old, code: '', reply: d.askerReply }], ['reject', old]]) {
    const r = await post(base, `/drafts/${d.id}/${action}`, form);
    assert.equal(r.status, 409, `${action} from an old page`);
    if (form.code) assert.match(r.body, /not what you read/);
  }
  let [now] = (await stateOf(base)).drafts;
  assert.deepEqual([now.status, now.askerReply], ['draft', 'What the other person wrote.'], 'nothing approved, rejected or written over');

  const form = { csrf, by: OWNER, code: now.code, reply: 'What the owner wrote after reading it.', note: now.itNote };
  for (let i = 0; i < 2; i += 1) assert.equal((await post(base, `/drafts/${d.id}/approve`, form)).status, 303, `press ${i + 1}`);
  [now] = (await stateOf(base)).drafts;
  assert.deepEqual(now.history.map((h) => h.action), ['drafted', 'edited', 'edited', 'approved']);
  assert.equal(now.askerReply, 'What the owner wrote after reading it.');

  const pressed = await Promise.all([1, 2].map(() => post(base, `/drafts/${d.id}/post`, { csrf })));
  assert.deepEqual(pressed.map((r) => r.status).sort(), [303, 409]);
  assert.equal((await post(base, `/drafts/${d.id}/post`, { csrf })).status, 409);
  assert.deepEqual(running.slack.posts().map((c) => c.body.thread_ts || null), [d.threadTs, null], 'the reply and the IT note, once');
});

// Commercial package 1, on the page. Wrong implementation it catches: a page with no way on after an uncertain post (the
// owner had only the command line), one that offers Post while a message may be in Slack, or one that sends the reply
// again to get the IT note out.
test('a post that ended unclear is settled on the page: what the owner saw is recorded, and only what is missing is sent', { skip: SKIP, timeout: 60000 }, async (t) => {
  const { running, base, csrf } = await started(t, ['--fake-session']);
  const [d] = (await sendAndSettle(base, csrf, { user: 'UDMS01', text: 'My laptop will not join the office Wi-Fi.' })).drafts;
  const card = async () => { const { body } = await request(base, '/'); return body.slice(body.indexOf(`id="draft-${d.id}"`), body.indexOf('<h2>What the fake Slack received</h2>')); };
  running.slack.onPost = (call, n) => ({ 1: 'drop', 2: 'lost' }[n] || null);
  assert.equal((await post(base, `/drafts/${d.id}/approve`, { csrf, by: OWNER })).status, 303);
  assert.equal((await post(base, `/drafts/${d.id}/post`, { csrf })).status, 502);
  let html = await card();
  assert.match(html, new RegExp(`action="/drafts/${d.id}/reconcile"`));
  assert.doesNotMatch(html, new RegExp(`action="/drafts/${d.id}/post"`), 'no Post button while the reply may be in the thread');
  assert.equal((await post(base, `/drafts/${d.id}/post`, { csrf })).status, 409);
  const { ts } = running.slack.posts()[0];
  assert.ok((await request(base, '/')).body.includes(`message ${ts}`), 'the page shows the id of each message the fake Slack took');

  // the attempt the page shows beside the question, as its form sends it
  const attempt = (/name="attempt" value="(\d+)"/.exec(html) || [])[1];
  const saw = { by: OWNER, message: 'reply', result: 'found', ts, attempt };
  assert.equal((await post(base, `/drafts/${d.id}/reconcile`, saw)).status, 403, 'no token');
  assert.equal((await request(base, `/drafts/${d.id}/reconcile`)).status, 405);
  assert.equal((await post(base, `/drafts/${d.id}/reconcile`, { ...saw, csrf, ts: '' })).status, 409, 'found names the message');
  assert.equal((await post(base, `/drafts/${d.id}/reconcile`, { ...saw, csrf, by: ' ' })).status, 400, 'a name is needed');
  assert.equal((await post(base, `/drafts/${d.id}/reconcile`, { ...saw, csrf, attempt: '2' })).status, 409, 'a look at another attempt');
  assert.equal((await post(base, `/drafts/${d.id}/reconcile`, { ...saw, csrf })).status, 303);
  assert.equal((await stateOf(base)).drafts[0].status, 'posted');

  assert.match(await card(), new RegExp(`action="/drafts/${d.id}/post"`), 'the IT note is still to be sent');
  assert.equal((await post(base, `/drafts/${d.id}/post`, { csrf })).status, 502, 'the note, its connection lost');
  assert.doesNotMatch(await card(), new RegExp(`action="/drafts/${d.id}/post"`));
  assert.equal((await post(base, `/drafts/${d.id}/reconcile`, { csrf, by: OWNER, message: 'note', result: 'missing', attempt: '1' })).status, 303);
  assert.equal((await post(base, `/drafts/${d.id}/post`, { csrf })).status, 303);
  assert.deepEqual(running.slack.posts().filter((c) => c.taken).map((c) => c.body.thread_ts || null), [d.threadTs, null]);
  html = await card();
  assert.doesNotMatch(html, /<form/, 'nothing is left to do');
  assert.match(html, /Posted in the thread after review/);
});

// Found by the review of package 1. Wrong implementations it catches: a page that offers only Post and Reject for a draft
// its approval no longer covers, so the one button that works throws it away; a Post form that sends a text the page never
// showed; and an approval that records an edit nobody made, because the stored text has Windows line ends.
test('the page offers a new approval when the old one covers the draft no more, and never posts what it did not show', { skip: SKIP, timeout: 60000 }, async (t) => {
  const { running, base, csrf } = await started(t, ['--fake-session']);
  const [d] = (await sendAndSettle(base, csrf, { user: 'UDMS01', text: 'My laptop will not join the office Wi-Fi.' })).drafts;
  const now = async () => (await stateOf(base)).drafts[0];
  const card = async () => { const { body } = await request(base, '/'); return body.slice(body.indexOf(`id="draft-${d.id}"`), body.indexOf('<h2>What the fake Slack received</h2>')); };
  const { Outbox } = require('./outbox.js');
  const box = new Outbox((await stateOf(base)).stateDir);
  const patch = (change) => { const x = JSON.parse(fs.readFileSync(box.file(d.id), 'utf8')); change(x); fs.writeFileSync(box.file(d.id), JSON.stringify(x)); };
  patch((x) => { x.askerReply = 'One.\r\nTwo.'; });
  let shown = await now();
  assert.equal((await post(base, `/drafts/${d.id}/approve`, { csrf, by: OWNER, code: shown.code, reply: 'One.\nTwo.', note: shown.itNote })).status, 303);
  assert.deepEqual((await now()).history.map((h) => h.action), ['drafted', 'approved'], 'nothing was edited');
  const old = (await now()).code;
  box.edit(d.id, { askerReply: 'Another person wrote this.' }, 'tech-2');
  shown = await now();
  assert.equal((await post(base, `/drafts/${d.id}/approve`, { csrf, by: 'tech-2', code: shown.code })).status, 303);
  assert.equal((await post(base, `/drafts/${d.id}/post`, { csrf, code: old })).status, 409, 'approved, but not what this page showed');
  assert.equal(running.slack.posts().length, 0);
  patch((x) => { x.askerReply = 'Changed behind the page.'; });
  assert.equal((await post(base, `/drafts/${d.id}/post`, { csrf })).status, 409);
  const html = await card();
  assert.match(html, new RegExp(`action="/drafts/${d.id}/approve"`), 'a way on');
  assert.match(html, /text changed after the approval/);
  shown = await now();
  assert.equal((await post(base, `/drafts/${d.id}/approve`, { csrf, by: OWNER, code: shown.code, reply: shown.askerReply, note: shown.itNote })).status, 303);
  running.slack.onPost = (call, n) => (n === 2 ? { error: 'is_archived' } : null);
  assert.equal((await post(base, `/drafts/${d.id}/post`, { csrf, code: (await now()).code })).status, 502, 'the reply is out, the note refused');
  patch((x) => { x.itNote = 'Another note.'; });
  assert.match(await card(), /Approve the IT note/);
  assert.equal((await post(base, `/drafts/${d.id}/approve`, { csrf, by: OWNER, code: (await now()).code })).status, 303);
  assert.equal((await post(base, `/drafts/${d.id}/post`, { csrf, code: (await now()).code })).status, 303);
  assert.deepEqual(running.slack.posts().filter((c) => c.taken).map((c) => c.body.thread_ts || null), [d.threadTs, null]);
});

// Found by the second review of package 1. Wrong implementation it catches: a page that offers only Post for a draft whose
// post was cut before it sent anything, and refuses it each time: the way on is a command line the page never names.
test('a post cut before it sent anything can be freed on the page', { skip: SKIP, timeout: 60000 }, async (t) => {
  const { running, base, csrf } = await started(t, ['--fake-session']);
  const [d] = (await sendAndSettle(base, csrf, { user: 'UDMS01', text: 'My laptop will not join the office Wi-Fi.' })).drafts;
  const now = async () => (await stateOf(base)).drafts[0];
  let shown = await now();
  assert.equal((await post(base, `/drafts/${d.id}/approve`, { csrf, by: OWNER, code: shown.code, reply: shown.askerReply, note: shown.itNote })).status, 303);
  const { Outbox } = require('./outbox.js');
  const box = new Outbox((await stateOf(base)).stateDir);
  const { spawnSync } = require('node:child_process');
  const { pid } = spawnSync(process.execPath, ['-e', '']);
  fs.writeFileSync(box.lockFile(d.id), `2026-12-23T00:00:00.000Z pid ${pid} 0011223344556677\n`);
  shown = await now();
  assert.equal((await post(base, `/drafts/${d.id}/post`, { csrf, code: shown.code })).status, 409);
  const { body } = await request(base, '/');
  assert.match(body, new RegExp(`action="/drafts/${d.id}/clear"`));
  assert.equal((await post(base, `/drafts/${d.id}/clear`, { csrf, by: ' ' })).status, 400, 'a name is needed');
  assert.equal((await post(base, `/drafts/${d.id}/clear`, { csrf, by: OWNER })).status, 303);
  assert.equal((await post(base, `/drafts/${d.id}/post`, { csrf, code: (await now()).code })).status, 303);
  assert.equal(running.slack.posts().filter((c) => c.taken).length, 2);
});

// Found by the third review of package 1. Wrong implementations it catches: a post that ended in the page's own process and
// kept its hold, taken for one that still runs, so nothing on the page works until it is started again; and the form that
// frees a draft shown for a rejected one, where it is refused for good.
test('a post whose mark failed is freed on the page without a restart; a rejected draft shows no form to free it', { skip: SKIP, timeout: 60000 }, async (t) => {
  const { running, base, csrf } = await started(t, ['--fake-session']);
  const [d] = (await sendAndSettle(base, csrf, { user: 'UDMS01', text: 'My laptop will not join the office Wi-Fi.' })).drafts;
  const now = async () => (await stateOf(base)).drafts.find((x) => x.id === d.id);
  let shown = await now();
  await post(base, `/drafts/${d.id}/approve`, { csrf, by: OWNER, code: shown.code, reply: shown.askerReply, note: shown.itNote });
  const { Outbox } = require('./outbox.js');
  const real = Outbox.prototype.markPosted;
  Outbox.prototype.markPosted = () => { throw new Error('EPERM'); };
  try { assert.equal((await post(base, `/drafts/${d.id}/post`, { csrf, code: (await now()).code })).status, 502); } finally { Outbox.prototype.markPosted = real; }
  assert.match((await request(base, '/')).body, new RegExp(`action="/drafts/${d.id}/clear"`));
  assert.equal((await post(base, `/drafts/${d.id}/clear`, { csrf, by: OWNER })).status, 303);
  assert.equal((await now()).status, 'posted');
  assert.equal(running.slack.posts().filter((c) => c.taken).length, 2);
  const other = (await sendAndSettle(base, csrf, { user: 'UDMS01', text: 'My laptop is slow since this morning.' })).drafts.find((x) => x.id !== d.id);
  await post(base, `/drafts/${other.id}/reject`, { csrf, by: OWNER });
  const box = new Outbox((await stateOf(base)).stateDir);
  const { pid } = require('node:child_process').spawnSync(process.execPath, ['-e', '']);
  fs.writeFileSync(box.lockFile(other.id), `2026-12-23T00:00:00.000Z pid ${pid} 0011223344556677 change\n`);
  assert.doesNotMatch((await request(base, '/')).body, new RegExp(`action="/drafts/${other.id}/clear"`));
});
