'use strict';
// p4b-races.js (outbox fix round 4): p4-races.js with one change, the point the child is held at. p4 held it inside
// fs.existsSync on the .posting file, the check the code before the fix made; the fix no longer calls it, so p4 would wait
// for a check that never comes. p4b holds the child for 1.5 s just before it writes the draft (fs.writeFileSync on the
// draft's .tmp file, which writePrivate renames over the draft): after the draft was read, checked and changed, the span
// the breaker's races need. The wait for that hold also ends when the child exits, as a child refused before it writes
// is never held. Everything else is p4's, every read, check and write the repository's own.
// Run: TMPDIR=/private/tmp node p4b-races.js <repo>
const repo = process.argv[2];
require(`${repo}/apps/slack/e2e/loopback-only.js`);
const { spawn } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const review = require(`${repo}/apps/slack/src/review.js`);
const { Outbox } = require(`${repo}/apps/slack/src/outbox.js`);
const { startFakeSlack } = require(`${repo}/apps/slack/e2e/fake-slack.js`);

const CHILD = `
const fs = require('node:fs');
const [repo, stateDir, id, op, by, text] = process.argv.slice(1);
const write = fs.writeFileSync;
fs.writeFileSync = (p, ...rest) => { if (String(p).includes(id) && String(p).endsWith('.tmp')) { process.stdout.write('checked\\n'); Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 1500); } return write(p, ...rest); };
const { Outbox } = require(repo + '/apps/slack/src/outbox.js');
const box = new Outbox(stateDir);
try { const d = op === 'edit' ? box.edit(id, { askerReply: text }, by) : box[op](id, by); process.stdout.write('wrote ' + d.status + '\\n'); } catch (e) { process.stdout.write('refused: ' + e.message + '\\n'); }
`;

function held(stateDir, id, op, by, text = '') {
  const child = spawn(process.execPath, ['-e', CHILD, repo, stateDir, id, op, by, text], { stdio: ['ignore', 'pipe', 'inherit'] });
  let out = '';
  const checked = new Promise((resolve) => { child.stdout.on('data', (c) => { out += c; if (out.includes('checked')) resolve(); }); child.on('exit', resolve); });
  const done = new Promise((resolve) => child.on('exit', () => resolve(out.trim())));
  return { checked, done };
}

(async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'r4fix-p4b-'));
  for (const d of ['state', 'guides-a']) fs.mkdirSync(path.join(root, d));
  const slack = await startFakeSlack({ teamId: 'T0AAAA1' });
  const config = { stateDir: path.join(root, 'state'), customers: [{ id: 'cust-a', teamId: 'T0AAAA1', helpChannels: ['C0HELPA'], itChannel: 'C0ITA', guidesDir: path.join(root, 'guides-a'), directory: { kind: 'fake', file: 'x' } }] };
  const file = path.join(root, 'config.json');
  fs.writeFileSync(file, JSON.stringify(config));
  const box = new Outbox(config.stateDir);
  const base = { customerId: 'cust-a', threadKey: 'T0AAAA1:C0HELPA:1700000000.000100', channel: 'C0HELPA', threadTs: '1700000000.000100', askerReply: 'T1: your printer is not broken.', itNote: '', lookups: [], problems: [] };
  const run = async (args) => { const err = []; const code = await review.main([...args, '--config', file], {}, { out: () => {}, err: (s) => err.push(s) }); return { code, err: err.join('').trim() }; };
  const show = (id) => { const d = box.get(id); return { status: d.status, reply: d.askerReply, history: d.history.map((h) => `${h.by} ${h.action}`) }; };
  const replies = () => slack.calls.filter((c) => c.path === '/api/chat.postMessage').map((c) => c.body.text);

  // R1: tech-1 approves (held between check and write); tech-2 edits in that span
  const a = box.add(base);
  const r1 = held(config.stateDir, a.id, 'approve', 'tech-1');
  await r1.checked;
  const e = await run(['edit', a.id, '--by', 'tech-2', '--reply', (fs.writeFileSync(path.join(root, 't2.txt'), 'T2: tech-2 changed this.'), path.join(root, 't2.txt'))]);
  console.log(`R1 tech-2 edit in the span: exit ${e.code}; draft then ${JSON.stringify(show(a.id))}`);
  console.log(`R1 tech-1 approve (child): ${await r1.done}`);
  console.log(`R1 final: ${JSON.stringify(show(a.id))}`);

  // R2: tech-2 edits an approved draft (held between check and write); a review post runs in that span
  const b = box.add({ ...base, threadKey: 'T0AAAA1:C0HELPA:1700000100.000100', threadTs: '1700000100.000100' });
  box.approve(b.id, 'tech-1');
  const r2 = held(config.stateDir, b.id, 'edit', 'tech-2', 'T2: tech-2 changed this.');
  await r2.checked;
  const p = await run(['post', b.id, '--fake-slack', slack.apiUrl]);
  console.log(`\nR2 review post in the span: exit ${p.code} ${p.err}; draft then ${JSON.stringify(show(b.id))}`);
  console.log(`R2 tech-2 edit (child): ${await r2.done}`);
  console.log(`R2 after both: ${JSON.stringify(show(b.id))}; lock file present: ${fs.existsSync(path.join(config.stateDir, 'outbox', `${b.id}.posting`))}`);
  const again = [await run(['approve', b.id, '--by', 'tech-2']), await run(['post', b.id, '--fake-slack', slack.apiUrl])];
  console.log(`R2 approve and post again: exits ${again.map((x) => x.code).join(', ')} ${again.map((x) => x.err).join(' ')}`);
  console.log(`R2 final: ${JSON.stringify(show(b.id))}`);
  console.log(`R2 replies the fake Slack received in thread 1700000100.000100: ${JSON.stringify(slack.calls.filter((c) => c.path === '/api/chat.postMessage' && c.body.thread_ts === '1700000100.000100').map((c) => c.body.text))}`);

  // R3: tech-1 rejects an approved draft (held); a review post runs in that span (the documented shortcut)
  const c = box.add({ ...base, threadKey: 'T0AAAA1:C0HELPA:1700000200.000100', threadTs: '1700000200.000100' });
  box.approve(c.id, 'tech-1');
  const r3 = held(config.stateDir, c.id, 'reject', 'tech-1');
  await r3.checked;
  const p3 = await run(['post', c.id, '--fake-slack', slack.apiUrl]);
  console.log(`\nR3 review post in the span: exit ${p3.code}; reject (child): ${await r3.done}`);
  console.log(`R3 final: ${JSON.stringify(show(c.id))}`);

  console.log(`\nall chat.postMessage calls: ${replies().length}; with an Authorization header: ${slack.calls.filter((x) => x.authorization).length}`);
  await slack.close();
  fs.rmSync(root, { recursive: true, force: true });
})().catch((e) => { console.error(e); process.exitCode = 1; });
