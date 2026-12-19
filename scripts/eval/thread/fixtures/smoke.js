#!/usr/bin/env node
'use strict';
// smoke.js: one run of the thread runner wired as a real run is (the HTTP fake Slack of apps/slack/e2e/fake-slack.js on
// 127.0.0.1, review.js posting through its real WebClient, the app downloading images with its own fetch), with a
// scripted session in place of claude and the judged tests' fake claude CLI as the judge. run.test.js cannot reach that
// wiring: the battery's socket tripwire refuses even loopback sockets. Two development threads, one image turn each.
// Usage: node scripts/eval/thread/fixtures/smoke.js <out: a new folder outside the repository>

require('../../../../apps/slack/e2e/loopback-only.js');
const fs = require('node:fs');
const path = require('node:path');

const run = require('../run.js');
const { startFakeSlack } = require('../../../../apps/slack/e2e/fake-slack.js');
const { scriptedClaude, answerOf } = require('./fakes.js');

const FAKE_CLI = path.join(__dirname, '..', '..', 'judged', 'fixtures', 'fake-claude.js');
const REPLY = 'Thank you for the picture: IT will look at this with you. I checked the directory and read your company\'s guide. What is confirmed is what the screen shows; the cause is not confirmed yet. One thing would help: tell us when it started. The IT team picks this up next and will reply here in this thread. Meanwhile please do not restart anything you have not saved.';

async function main(out) {
  if (!out) throw new Error('usage: node scripts/eval/thread/fixtures/smoke.js <out>');
  const side = `${out}-judge`;
  fs.mkdirSync(side, { recursive: true });
  const cfg = path.join(side, 'judge.json');
  fs.writeFileSync(cfg, JSON.stringify({ log: path.join(side, 'judge.log'), judge: { met: true, present: false, score: 2, cost: 0.02 } }));
  const session = scriptedClaude(() => ({ answer: answerOf({ reply: REPLY }), cost: 0.1 }));
  let slack = null;
  const code = await run.main(
    ['--threads', path.join(__dirname, '..', 'dev-threads.jsonl'), '--out', out, '--label', 'smoke: scripted session, fake judge', '--only', 'th-helpdesk-02,th-networking-04', '--execute'],
    { out: (s) => console.log(s), err: (s) => console.error(s) },
    { session: { runClaude: session }, startSlack: async () => (slack = await startFakeSlack()), judge: { command: process.execPath, prefixArgs: [FAKE_CLI, '--fake-config', cfg], env: { PATH: process.env.PATH } } },
  );
  console.log(`sessions started: ${session.calls.length}; image turns shown to the session: ${session.calls.filter((c) => /\(image\/png, \d+ bytes\)/.test(c.prompt)).length}`);
  for (const c of slack.calls) console.log(`fake Slack: ${c.method} ${c.path}${c.authorization ? ' (bot token)' : ''}${c.body && c.body.channel ? ` channel ${c.body.channel}` : ''}${c.body && c.body.thread_ts ? ` thread_ts ${c.body.thread_ts}` : ''}${'at' in c ? ` at ${c.at}` : ' (no time)'}`);
  for (const l of fs.readFileSync(path.join(out, 'results.jsonl'), 'utf8').trim().split('\n')) {
    const r = JSON.parse(l);
    console.log(`turn: ${r.thread} ${r.turn} ${r.state}${r.tainted ? ' tainted' : ''} image ${r.image || '-'} review exit ${r.post ? r.post.code : '-'}`);
  }
  console.log(`exit ${code}`);
  process.exitCode = code;
}

main(process.argv[2]).catch((e) => { console.error(e.stack || String(e)); process.exitCode = 1; });
