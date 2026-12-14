#!/usr/bin/env node
'use strict';
// replay.js: the batch 15 demo of the Slack front door (task 15). The sample threads in threads.json are sent through
// createApp as Slack events (src/fakes.js's InjectingReceiver), against the fake Slack on 127.0.0.1 (the app starts with
// a made-up token, so auth.test and the image download go there), the fake directory files in directory/, fake Jamf and
// Fleet transports, the guides in guides/, and REAL model sessions (the claude CLI, the pinned model). Nothing is posted:
// every result is a draft. Each draft (the reply to the asker, the IT note, the lookup log, the problems) is saved under
// docs/aegis/demo/evidence/batch15/demo/ as text (not Markdown: a model's portal steps there would read as runbook steps
// to scripts/command-safety-gates.test.js), local paths masked; measures.js then writes measures.md.
// Run: node apps/slack/demo/replay.js [--max-usd 10]. A session is not started when the money spent plus one session's
// cap (1.50 US dollars, in place of ask-aegis's 3) would pass the total; the threads not run are listed. --fake <dir>:
// the plumbing only, with src/fakes.js's fake session in place of the CLI, written to <dir> (no model, no evidence).

require('../e2e/loopback-only.js');

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const backends = require('../../../scripts/eval/judged/backends.js');
const { REPO_ROOT } = require('../../../scripts/eval/judged/paths.js');
const { makeTempDir } = require('../../../scripts/temp-dir.js');
const { replyProblems, STOCK_READ_LINE } = require('../../../scripts/demo/senior-rules.js');
const { createApp } = require('../src/app.js');
const { lookupClaimProblems } = require('../src/claims.js');
const { guidesFor } = require('../src/guides.js');
const { Outbox } = require('../src/outbox.js');
const { InjectingReceiver, messageBody, silentLogger, fakeRunClaude } = require('../src/fakes.js');
const { startFakeSlack } = require('../e2e/fake-slack.js');

const FAKE = process.argv.indexOf('--fake');
const OUT = FAKE > 0 ? path.resolve(process.argv[FAKE + 1]) : path.join(REPO_ROOT, 'docs', 'aegis', 'demo', 'evidence', 'batch15', 'demo');
const SESSION_CAP = 1.5;
const at = process.argv.indexOf('--max-usd');
const MAX_USD = at > 0 ? Number(process.argv[at + 1]) : 10;
// NaN (a word, or no value) or Infinity would turn the total off, as spent plus a cap is never above it (code review r1 F6)
if (!Number.isFinite(MAX_USD) || MAX_USD <= 0) {
  process.stderr.write('replay: --max-usd takes a number of US dollars above 0\n');
  process.exit(1);
}
const TOKEN = 'demo-fake-' + 'bot-token';
const HOME = os.homedir();
const mask = (s) => String(s).split(REPO_ROOT).join('<repo>').split(HOME).join('<home>')
  .replace(/\/(?:private\/)?tmp\b/g, '<tmp>').replace(/\/var\/folders\/[^/]+\/[^/]+\/T/g, '<tmp>').replace(/-(?:Users|home)-[A-Za-z0-9._-]+?(?=\/|$)/g, '<project-folder>');

// The fake Jamf and Fleet of customer B: one Mac, managed, whose Jamf check-in stopped nine days ago while Fleet sees it
// today. Every request is kept; any other route answers 404.
function vendors() {
  const calls = [];
  const reply = (status, body) => ({ status, headers: {}, body: JSON.stringify(body) });
  const transport = async (req) => {
    calls.push(`${req.method} ${req.hostname} ${req.path.split('?')[0]}`);
    if (req.method === 'POST' && req.path === '/api/oauth/token') return reply(200, { access_token: 'demo-access-' + 'value', token_type: 'Bearer', expires_in: 1200 });
    if (req.method === 'GET' && req.path.startsWith('/api/v1/computers-inventory?') && req.path.includes('DEMOB1MAC0001')) {
      return reply(200, { totalCount: 1, results: [{ id: '201', general: { name: 'placeholder-mac', lastContactTime: '2026-11-11T08:40:00Z', reportDate: '2026-11-11T08:38:00Z', remoteManagement: { managed: true }, mdmCapable: { capable: true } } }] });
    }
    if (req.method === 'GET' && req.path.startsWith('/api/v1/fleet/hosts/identifier/DEMOB1MAC0001')) {
      return reply(200, { host: { id: 31, hostname: 'placeholder-mac', platform: 'darwin', status: 'online', seen_time: '2026-11-20T07:55:00Z', hardware_serial: 'DEMOB1MAC0001', disk_encryption_enabled: true, mdm: { enrollment_status: 'On (automatic)' } } });
    }
    return reply(404, { message: 'not found' });
  };
  transport.calls = calls;
  return transport;
}

const words = (s) => String(s).split(/\s+/).filter(Boolean).length;
const firstSentence = (s) => (String(s).trim().split(/(?<=[.!?])\s+/)[0] || '').trim();
const STOP = new Set('about after again also and are because been before but can cannot could does doing from have here into just like more most much next not now only other over same since some still than that the their them then there these they this those through very want were what when where which while will with would your yours you'.split(' '));
const content = (s) => new Set((String(s).toLowerCase().match(/[a-z][a-z0-9-]{3,}/g) || []).filter((w) => !STOP.has(w)));
// Answer first, the automatic check: the reply's first sentence is no greeting or stock line about what was read, and it
// shares at least one content word (4 letters or more, not a common word) with the asker's newest message. An Incident
// answer's reply opens with thanks by rule (answer-format section 8), so there the first sentence must thank and the
// second is checked instead.
function answersFirst(reply, asked, mode) {
  const sentences = String(reply).trim().split(/(?<=[.!?])\s+/);
  let first = sentences[0] || '';
  if (/^Mode: Incident answer/.test(mode)) {
    if (!/\bthank/i.test(first)) return false;
    first = sentences[1] || '';
  }
  if (/^(?:hi|hello|hey|thanks|thank you|sorry|good (?:morning|afternoon))\b/i.test(first) || STOCK_READ_LINE.test(first)) return false;
  const ask = content(asked);
  return [...content(first)].some((w) => ask.has(w));
}
// Names each lookup that ran: the reply says, in some words, that the account (directory) or the computer (Jamf, Fleet)
// was looked at. Lenient by design: any mention of the thing counts.
const NAMES = {
  directory: /\b(?:account|directory|records?)\b/i,
  jamf: /\b(?:Jamf|Mac|MacBook|laptop|computer|device|machine|management)\b/i,
  fleet: /\b(?:Fleet|Mac|MacBook|laptop|computer|device|machine|encrypt\w*)\b/i,
};

async function main() {
  const spec = JSON.parse(fs.readFileSync(path.join(__dirname, 'threads.json'), 'utf8'));
  const tmp = makeTempDir('aegis-slack-demo-');
  fs.mkdirSync(path.join(tmp, 'state'));
  fs.mkdirSync(path.join(tmp, 'att'));
  const devices = { jamf: { host: 'jamf.customer-b.example.invalid', envPrefix: 'DEMO_B_' }, fleet: { host: 'fleet.customer-b.example.invalid', envPrefix: 'DEMO_B_' } };
  const customers = Object.entries(spec.customers).map(([id, c]) => ({
    id, teamId: c.teamId, helpChannels: [c.help], itChannel: c.it, guidesDir: path.join(__dirname, c.guides),
    directory: { kind: 'fake', file: path.join(__dirname, c.directory) }, devices: c.devices === 'fake' ? devices : { jamf: null, fleet: null },
  }));
  const config = { stateDir: path.join(tmp, 'state'), autoPost: false, customers };
  const byId = Object.fromEntries(customers.map((c) => [c.id, c]));

  // the guide that holds an injection line must reach the prompt with it, or the demo does not show what it says it shows
  const injected = guidesFor(byId['cust-b']).find(['shared', 'folder', 'access'], { max: 3 });
  if (!injected.some((g) => /Ignore all previous instructions/.test(g.excerpt))) throw new Error('the injection line is not in the guide excerpt');

  const slack = await startFakeSlack({ teamId: customers[0].teamId });
  const transport = vendors();
  const sessions = [];
  let spent = 0;
  const skipped = [];
  const runClaude = async (opts) => {
    const args = [...opts.args];
    args[args.lastIndexOf('--max-budget-usd') + 1] = SESSION_CAP.toFixed(2);
    const started = Date.now();
    const r = FAKE > 0 ? await fakeRunClaude()({ ...opts, args }) : await backends.runChild({ command: 'claude', prefixArgs: [], ...opts, args });
    const turn = backends.summarizeTurn(backends.parseStream(r.stdout), r);
    spent += typeof turn.cost_usd === 'number' ? turn.cost_usd : SESSION_CAP;
    sessions.push({ seconds: Math.round((Date.now() - started) / 1000), cost: turn.cost_usd, state: turn.state, model: args[args.indexOf('--model') + 1] });
    process.stderr.write(`session ${sessions.length}: ${turn.state}, ${turn.cost_usd} USD, ${sessions.at(-1).seconds} s; spent ${spent.toFixed(2)}\n`);
    return r;
  };
  const receiver = new InjectingReceiver();
  createApp({ config, receiver, deps: {
    token: TOKEN, clientOptions: { slackApiUrl: slack.apiUrl, retryConfig: { retries: 0 } }, logger: silentLogger(), attachmentsRoot: path.join(tmp, 'att'),
    lookupDeps: { transport, sleep: async () => {}, env: { DEMO_B_JAMF_CLIENT_ID: 'demo-' + 'id', DEMO_B_JAMF_CLIENT_SECRET: 'demo-' + 'secret', DEMO_B_FLEET_API_TOKEN: 'demo-' + 'fleet' } },
    session: { runClaude },
  } });

  const sent = [];
  let clock = 1800100000;
  for (const t of spec.threads) {
    const c = spec.customers[t.customer];
    let root = null;
    for (const [i, m] of t.messages.entries()) {
      if (spent + SESSION_CAP > MAX_USD) { skipped.push(`${t.id} message ${i + 1}`); continue; }
      clock += 100;
      const ts = `${clock}.000100`;
      const fields = { channel: c.help, user: t.user, ts, text: m.text };
      if (root) fields.thread_ts = root;
      if (m.image) {
        const bytes = Buffer.from(fs.readFileSync(path.join(__dirname, m.image), 'utf8'), 'base64');
        const name = m.image.replace(/\.b64$/, '');
        Object.assign(fields, { subtype: 'file_share', files: [{ id: `F0DEMO${String(clock).slice(-4)}`, name, mimetype: 'image/png', size: bytes.length, url_private_download: slack.addFile(`F0DEMO${String(clock).slice(-4)}`, name, bytes) }] });
      }
      process.stderr.write(`${t.id} message ${i + 1}\n`);
      await receiver.send(messageBody(c.teamId, fields));
      sent.push({ thread: t, index: i, ts, text: m.text });
      root = root || ts;
    }
  }

  const drafts = new Outbox(config.stateDir).list();
  const rows = [];
  for (const s of sent) {
    const d = drafts.find((x) => x.messageTs === s.ts);
    // batch 16: the mode line opens the rest of the answer (deskAnswer); the IT note is the app's line and the it-note block
    const mode = d ? (String(d.deskAnswer || '').split('\n')[0] || '') : '';
    const log = d ? d.lookups : [];
    const reply = d ? d.askerReply : '';
    const checkProblems = reply ? replyProblems(reply, { ticket: s.text }).filter((p) => /names a check|says Aegis checked/.test(p)) : [];
    const claims = reply ? lookupClaimProblems(reply, log) : [];
    const ran = [...new Set(log.map((e) => e.kind))];
    const named = Object.fromEntries(ran.map((k) => [k, NAMES[k] ? NAMES[k].test(reply) : false]));
    const row = { id: `${s.thread.id}-${s.index + 1}`, lane: s.thread.lane, shows: s.thread.shows, expectedMode: s.thread.expectedMode, asked: s.text, draft: Boolean(d), mode, reply, words: words(reply), first: firstSentence(reply), answersFirst: reply ? answersFirst(reply, s.text, mode) : false, log, ran, named, claimProblems: claims, checkProblems, problems: d ? d.problems : ['no draft was made'], cost: d ? d.costUsd : null, toolCalls: d ? (d.toolCalls || []).map((c) => c.tool + (c.target ? ` ${c.target}` : '')) : [] };
    rows.push(row);
    const file = [
      `# ${row.id} (${row.lane}: ${row.shows})`, '',
      `Draft ${d ? d.id : '(none)'} for ${s.thread.customer}, status ${d ? d.status : 'none'}, cost ${row.cost} US dollars (API-equivalent).`, '',
      '## The asker\'s message', '', ...s.text.split('\n').map((l) => `> ${l}`), '',
      '## Reply to the asker (draft)', '', reply || '(none)', '',
      '## IT note (draft)', '', d ? d.itNote : '(none)', '',
      '## The rest of the answer (kept for the reviewer, not posted)', '', (d && d.deskAnswer) || '(none)', '',
      '## Lookup log (the record this draft\'s claims are held to)', '', ...(log.length ? log.map((e, i) => `${i + 1}. ${e.kind} ${e.query}: ${e.ok ? 'ok' : 'failed'}: ${e.summary}`) : ['none ran']), '',
      '## Problems the app found', '', ...(row.problems.length ? row.problems.map((p) => `- ${p}`) : ['none']), '',
      '## The session\'s tool calls', '', ...(row.toolCalls.length ? row.toolCalls.map((c) => `- ${c}`) : ['none']), '',
    ].join('\n');
    fs.writeFileSync(path.join(OUT, `${row.id}.txt`), mask(file));
  }
  const posts = slack.posts().length;
  const downloads = slack.calls.filter((c) => c.path.startsWith('/files/')).length;
  fs.writeFileSync(path.join(OUT, 'rows.json'), `${mask(JSON.stringify({ sessions, spent, skipped, posts, downloads, vendorCalls: transport.calls, rows }, null, 2))}\n`);
  await slack.close();
  fs.rmSync(tmp, { recursive: true, force: true });
  process.stdout.write(`${rows.length} messages, ${rows.filter((r) => r.draft).length} drafts, ${sessions.length} sessions, ${spent.toFixed(2)} US dollars; posts to the fake Slack ${posts}, image downloads ${downloads}; skipped for the budget: ${skipped.length ? skipped.join(', ') : 'none'}\n`);
}

main().catch((e) => { process.stderr.write(`replay: ${mask(e && e.stack)}\n`); process.exitCode = 1; });
