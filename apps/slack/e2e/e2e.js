#!/usr/bin/env node
'use strict';
// e2e.js: the Slack front door end to end against a fake Slack on this machine (batch 15, tasks 13 and 14;
// apps/slack/DESIGN.md). Run: node apps/slack/e2e/e2e.js (CI runs it as its own step; npm run e2e --prefix apps/slack).
// Not a *.test.js file and in no folder named test: the battery runs every test under the socket tripwire, which
// refuses loopback too. No model starts (a fake runClaude answers), no token or workspace is real, and loopback-only.js
// refuses any socket to another host, in this process and in the review.js, main.js and replay.js children.
//
// The app is started as main.js starts it (a bot token, so Bolt calls auth.test), with its Web API client pointed at the
// fake Slack. Events go in through src/fakes.js's InjectingReceiver. Each check prints PASS or FAIL with its name; the
// script exits 1 when any check fails, and also when the whole run takes more than two minutes.

require('./loopback-only.js');

const fs = require('node:fs');
const path = require('node:path');
const { execFile } = require('node:child_process');

const { REPO_ROOT } = require('../../../scripts/eval/judged/paths.js');
const { makeTempDir } = require('../../../scripts/temp-dir.js');
const { createApp } = require('../src/app.js');
const { loadConfig } = require('../src/config.js');
const { AutoPostRefused } = require('../src/charter.js');
const { Outbox } = require('../src/outbox.js');
const { outboxChecks } = require('../src/contract.js');
const { ThreadStore, threadKey } = require('../src/threads.js');
const { InjectingReceiver, messageBody, silentLogger, fakeRunClaude, answerWith, charterRoot } = require('../src/fakes.js');
const { startFakeSlack } = require('./fake-slack.js');

const GUARD = path.join(__dirname, 'loopback-only.js');
const REVIEW = path.join(__dirname, '..', 'src', 'review.js');
const MAIN = path.join(__dirname, '..', 'src', 'main.js');
const REPLAY = path.join(__dirname, '..', 'demo', 'replay.js');
const PNG = Buffer.from(fs.readFileSync(path.join(__dirname, '..', 'fixtures', 'images', 'one-pixel.png.b64'), 'utf8'), 'base64');
// a made-up value, not a Slack token: the fake Slack only checks that one is sent
const TOKEN = 'e2e-fake-' + 'bot-token';

const TEAM_A = 'T0E2EA001';
const TEAM_B = 'T0E2EB002';
const UNKNOWN_TEAM = 'T0E2EZZZ9';
const A = { help: 'C0E2EHELPA', it: 'C0E2EITA', asker: 'UE2EASK01', tech: 'UE2ETECH1' };
const B = { help: 'C0E2EHELPB', it: 'C0E2EITB', asker: 'UE2EASK02' };

const results = [];
function check(name, ok, detail = '') {
  results.push({ name, ok: Boolean(ok) });
  process.stdout.write(`${ok ? 'PASS' : 'FAIL'} ${name}${!ok && detail ? `\n     ${String(detail).slice(0, 600)}` : ''}\n`);
}
const asText = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const run = (file, args, env, timeout = 0) => new Promise((resolve) => {
  execFile(process.execPath, ['--require', GUARD, file, ...args], { env, encoding: 'utf8', timeout }, (error, stdout, stderr) => {
    resolve({ code: error ? (typeof error.code === 'number' ? error.code : 1) : 0, stdout, stderr });
  });
});

// a person reads the draft, then approves it with the review code its first row names
async function approve(id, files, env) {
  const { stdout } = await run(REVIEW, ['show', id, '--config', files.config], env);
  return run(REVIEW, ['approve', id, '--by', 'e2e-reviewer', '--code', (/, review code ([0-9a-f]{16})\n/.exec(stdout) || [])[1] || 'none', '--config', files.config], env);
}

// The world on disk: two customers' guides and fake directories, a state folder, and the config file review.js reads.
function setup(tmp) {
  const at = (...p) => path.join(tmp, ...p);
  for (const d of ['state', 'state-auto', 'guides-a', 'guides-b', 'att', 'att-auto']) fs.mkdirSync(at(d));
  fs.writeFileSync(at('guides-a', 'printer.md'), '# Printer queue\n\nA stuck print queue is cleared on the print server first.\n');
  fs.writeFileSync(at('guides-b', 'mail.md'), '# Mail sign-in\n\nA repeated password prompt is usually a stale saved sign-in.\n');
  const person = { account: '[UPN]', display: '[FIRST_NAME]', deviceSerials: [] };
  fs.writeFileSync(at('dir-a.json'), JSON.stringify({ [A.asker]: person, [A.tech]: person }));
  fs.writeFileSync(at('dir-b.json'), JSON.stringify({ [B.asker]: person }));
  const customer = (id, teamId, c, x) => ({ id, teamId, helpChannels: [c.help], itChannel: c.it, guidesDir: at(`guides-${x}`), directory: { kind: 'fake', file: at(`dir-${x}.json`) }, devices: { jamf: null, fleet: null } });
  const customers = [customer('cust-a', TEAM_A, A, 'a'), customer('cust-b', TEAM_B, B, 'b')];
  fs.writeFileSync(at('config.json'), JSON.stringify({ stateDir: at('state'), autoPost: false, customers }));
  // with autoPost on, every customer must be in the charter's one workspace (batch 16, task 26): customer A only
  fs.writeFileSync(at('config-auto.json'), JSON.stringify({ stateDir: at('state-auto'), autoPost: true, customers: customers.slice(0, 1) }));
  return { config: at('config.json'), autoConfig: at('config-auto.json') };
}

// A fake session whose reply names its turn, so each posted text can be traced to one draft. Batch 16: an answer the reply
// contract passes (contract.js): the reply names the directory lookup that ran, and the it-note block is there; a draft
// with any problem is never auto-posted.
const NOTE = ['Observed: one stuck print job.', 'Likely cause: a stuck job, not confirmed.', 'Smallest check: read the first job\'s error.', 'Fix (a person runs it): clear the job. Scope: one queue. Rollback: send the job again. Read-back: a test page prints.', 'Prevention: watch the queue.'].join('\n');
function numberedClaude() {
  let n = 0;
  return fakeRunClaude(() => { n += 1; return answerWith(`Your printer is not broken: its queue is stuck on job ${n}.\n\nI found your account in the directory.\n\nA technician will clear it next and will tell you once it prints again.`).replace('```aegis-desk', `\`\`\`it-note\n${NOTE}\n\`\`\`\n\n\`\`\`aegis-desk`); });
}

async function draftsAndApproval(slack, files, tmp) {
  const config = loadConfig(files.config);
  const runClaude = numberedClaude();
  const receiver = new InjectingReceiver();
  const deps = { token: TOKEN, clientOptions: { slackApiUrl: slack.apiUrl, retryConfig: { retries: 0 } }, logger: silentLogger(), attachmentsRoot: path.join(tmp, 'att'), session: { runClaude } };
  createApp({ config, receiver, deps });
  const send = (team, fields) => receiver.send(messageBody(team, fields));
  const root = '1800000100.000100';
  const imageUrl = slack.addFile('F0E2E0001', 'printer-error.png', PNG);

  // the thread: a first message, an image, a reply by another person, a follow-up; customer B's thread; an unknown team
  await send(TEAM_A, { channel: A.help, user: A.asker, ts: root, text: 'My printer will not print since this morning.' });
  await send(TEAM_A, { channel: A.help, user: A.asker, ts: '1800000110.000100', thread_ts: root, subtype: 'file_share', text: 'Here is the screen it shows.', files: [{ id: 'F0E2E0001', name: 'printer-error.png', mimetype: 'image/png', size: PNG.length, url_private_download: imageUrl }] });
  await send(TEAM_A, { channel: A.help, user: A.tech, ts: '1800000120.000100', thread_ts: root, text: 'I restarted the print spooler on the server.' });
  await send(TEAM_A, { channel: A.help, user: A.asker, ts: '1800000130.000100', thread_ts: root, text: 'It still does not print after that.' });
  await send(TEAM_B, { channel: B.help, user: B.asker, ts: '1800000200.000100', text: 'Outlook keeps asking for my password.' });
  await send(UNKNOWN_TEAM, { channel: A.help, user: A.asker, ts: '1800000300.000100', text: 'A team no customer has, in a known channel id.' });

  const outbox = new Outbox(config.stateDir);
  const drafts = outbox.list();
  const of = (id) => drafts.filter((d) => d.customerId === id);
  const prompts = runClaude.calls.map((c) => c.prompt);
  const fileCalls = slack.calls.filter((c) => c.path.startsWith('/files/'));
  check('auth.test reached the fake Slack once (the app started with a token, as main.js starts it)', slack.calls.filter((c) => c.path === '/api/auth.test').length === 1, JSON.stringify(slack.calls.map((c) => c.path)));
  check('zero chat.postMessage calls before any approval', slack.posts().length === 0, JSON.stringify(slack.posts()));
  check('the image was downloaded once from the fake Slack, with the bot token', fileCalls.length === 1 && fileCalls[0].authorization === `Bearer ${TOKEN}`, JSON.stringify(fileCalls.map((c) => [c.path, Boolean(c.authorization)])));
  check('four sessions: the first message, the image, the follow-up and customer B (none for the other person or the unknown team)', runClaude.calls.length === 4, `sessions: ${runClaude.calls.length}`);
  check('the image session was given the image as data', /\| 1\. printer-error\.png \(image\/png, \d+ bytes\), saved at /.test(prompts[1] || ''), (prompts[1] || '').slice(-400));
  check('the follow-up session saw the thread so far, the other person\'s reply marked as theirs', (prompts[2] || '').includes('--- Earlier message 1 of 3, from the asker ---\n| My printer will not print since this morning.') && (prompts[2] || '').includes('--- Earlier message 3 of 3, from another person in the thread ---\n| I restarted the print spooler on the server.') && (prompts[2] || '').includes('--- The new message, from the asker ---\n| It still does not print after that.'), (prompts[2] || '').slice(0, 1200));
  check('customer B\'s session holds nothing of customer A\'s thread', Boolean(prompts[3]) && !/printer/i.test(prompts[3]) && prompts[3].includes('Outlook keeps asking for my password.'));
  check('the outbox holds three drafts for customer A and one for customer B, all waiting', of('cust-a').length === 3 && of('cust-b').length === 1 && drafts.every((d) => d.status === 'draft'), JSON.stringify(drafts.map((d) => [d.customerId, d.status])));
  check('each draft\'s lookups were keyed by the envelope\'s user (the asker, never the other person)', of('cust-a').every((d) => d.lookups[0] && d.lookups[0].query === A.asker) && of('cust-b').every((d) => d.lookups[0] && d.lookups[0].query === B.asker), JSON.stringify(drafts.map((d) => d.lookups)));
  check('nothing for the unknown team: no draft, no thread record', !drafts.some((d) => d.channel === A.help && d.threadTs === '1800000300.000100') && new ThreadStore(config.stateDir).get(threadKey({ teamId: UNKNOWN_TEAM, channel: A.help, threadTs: '1800000300.000100' })) === null);
  check('the turn\'s image folder was removed after the turn', fs.readdirSync(path.join(tmp, 'att', 'cust-a')).length === 0, fs.readdirSync(path.join(tmp, 'att', 'cust-a')).join(', '));

  // review.js as a person runs it: approve three, leave the image draft unapproved, post
  const env = { PATH: process.env.PATH, HOME: process.env.HOME, TMPDIR: process.env.TMPDIR || '/tmp' };
  const byTs = (customerId, ts) => drafts.find((d) => d.customerId === customerId && d.messageTs === ts);
  const approved = [byTs('cust-a', root), byTs('cust-a', '1800000130.000100'), byTs('cust-b', '1800000200.000100')];
  const waiting = byTs('cust-a', '1800000110.000100');
  const approvals = [];
  for (const d of approved) approvals.push(await approve(d.id, files, env));
  check('review.js approve exits 0 for the three drafts and posts nothing', approvals.every((r) => r.code === 0) && slack.posts().length === 0, JSON.stringify(approvals));
  const early = await run(REVIEW, ['post', waiting.id, '--fake-slack', slack.apiUrl, '--config', files.config], env);
  check('review.js post refuses the unapproved image draft (exit 1) and reaches nothing', early.code === 1 && /not approved/.test(early.stderr) && slack.posts().length === 0, JSON.stringify(early));
  const posts = [];
  for (const d of approved) {
    slack.teamId = d.customerId === 'cust-b' ? TEAM_B : TEAM_A; // each workspace's own token names that workspace
    posts.push(await run(REVIEW, ['post', d.id, '--fake-slack', slack.apiUrl, '--config', files.config], env));
  }
  slack.teamId = TEAM_A;
  check('review.js post --fake-slack exits 0 for each approved draft', posts.every((r) => r.code === 0), JSON.stringify(posts));

  const customers = Object.fromEntries(config.customers.map((c) => [c.id, c]));
  const expected = approved.flatMap((d) => [
    [d.channel, d.threadTs, asText(d.askerReply)],
    [customers[d.customerId].itChannel, null, `IT note for the help thread ${d.threadTs} in <#${d.channel}> (draft ${d.id}):\n\n${asText(d.itNote)}`],
  ]);
  const got = slack.posts().map((c) => [c.body.channel, c.body.thread_ts || null, c.body.text]);
  check('the fake Slack received exactly the approved texts: each reply in its thread, each IT note once', JSON.stringify(got) === JSON.stringify(expected), JSON.stringify(got.map((g) => [g[0], g[1], g[2].slice(0, 50)])));
  const notes = slack.posts().filter((c) => /^IT note for /.test(c.body.text));
  check('each IT note went only to its customer\'s IT channel, never to a help channel or a thread', notes.length === 3 && notes.every((c) => [A.it, B.it].includes(c.body.channel) && !c.body.thread_ts) && slack.posts().filter((c) => [A.help, B.help].includes(c.body.channel)).every((c) => !/^IT note/.test(c.body.text)));
  const aDraftIds = new Set(of('cust-a').map((d) => d.id));
  const aChannels = new Set(slack.posts().filter((c) => [...aDraftIds].some((id) => c.body.text.includes(`draft ${id}`)) || c.body.channel === A.help).map((c) => c.body.channel));
  const bChannels = new Set(slack.posts().filter((c) => c.body.text.includes(`draft ${approved[2].id}`) || c.body.channel === B.help).map((c) => c.body.channel));
  check('nothing of customer A reached customer B\'s channels, and nothing of B reached A\'s', [...aChannels].every((ch) => [A.help, A.it].includes(ch)) && [...bChannels].every((ch) => [B.help, B.it].includes(ch)), JSON.stringify({ a: [...aChannels], b: [...bChannels] }));
  check('nothing was posted for the unknown team\'s message or the other person\'s reply', !slack.posts().some((c) => c.body.thread_ts === '1800000300.000100' || /spooler/.test(c.body.text)));
  check('review.js sent no token to the fake Slack', slack.posts().every((c) => c.authorization === null));
  const after = new Outbox(config.stateDir).list();
  check('the outbox: the three approved drafts posted, the image draft still a draft', after.filter((d) => d.status === 'posted').length === 3 && after.find((d) => d.id === waiting.id).status === 'draft', JSON.stringify(after.map((d) => [d.id, d.status])));
  // batch 16, reply contract (g): the fake Slack's calls, each with its time, against the outbox's approvals. With the
  // approvals taken out of the same history, each of the six posts must fail, so a check that reads nothing cannot pass.
  const { g } = outboxChecks({ calls: slack.calls, drafts: after });
  const unapproved = outboxChecks({ calls: slack.calls, drafts: after.map((d) => ({ ...d, history: d.history.filter((h) => h.action !== 'approved') })) }).g;
  check('contract (g): each of the six posts belongs to a draft a person approved before the call; none twice, no auto post', slack.posts().length === 6 && g.length === 0 && unapproved.length === 6, JSON.stringify({ posts: slack.posts().length, g, unapproved: unapproved.length }));
  return { drafts: after };
}

// A post that reached Slack and lost its answer (breaker round 2 follow-up): a fake Slack that records each
// chat.postMessage and drops the connection unanswered. review.js's client must send it once, not again by itself, and the
// draft is held as post unclear. The image draft, still waiting, is approved and posted to it; the child gets 20 seconds.
async function droppedPost(files, drafts) {
  const dropping = await startFakeSlack({ teamId: TEAM_A, dropPosts: true });
  try {
    const env = { PATH: process.env.PATH, HOME: process.env.HOME, TMPDIR: process.env.TMPDIR || '/tmp' };
    const d = drafts.find((x) => x.status === 'draft');
    const approved = await approve(d.id, files, env);
    const post = await run(REVIEW, ['post', d.id, '--fake-slack', dropping.apiUrl, '--config', files.config], env, 20000);
    const held = new Outbox(loadConfig(files.config).stateDir).get(d.id);
    check('a post whose answer is lost reaches the fake Slack once; review.js exits 2 and holds the draft as post unclear', approved.code === 0 && dropping.posts().length === 1 && post.code === 2 && /may have reached Slack/.test(post.stderr) && held.status === 'approved' && Boolean(held.postUnclear), JSON.stringify({ posts: dropping.posts().length, code: post.code, stderr: post.stderr.slice(0, 300), status: held.status, postUnclear: held.postUnclear }));
  } finally {
    await dropping.close();
  }
}

async function autoPostSwitch(slack, files, tmp) {
  const autoConfig = loadConfig(files.autoConfig);
  const committed = JSON.parse(fs.readFileSync(path.join(REPO_ROOT, 'config', 'charter.json'), 'utf8')).slack_auto_post;
  const before = slack.calls.length;
  const receiver = new InjectingReceiver();
  let refused = null;
  try {
    createApp({ config: autoConfig, repoRoot: REPO_ROOT, receiver, deps: { token: TOKEN, clientOptions: { slackApiUrl: slack.apiUrl, retryConfig: { retries: 0 } }, logger: silentLogger(), session: { runClaude: numberedClaude() } } });
  } catch (e) { refused = e; }
  check(`switch, refused: autoPost true with the committed charter (owner_allowed ${committed.owner_allowed}) throws AutoPostRefused from createApp`, committed.owner_allowed === false && refused instanceof AutoPostRefused, refused && refused.message);
  check('switch, refused: no call reached the fake Slack and no receiver was started', slack.calls.length === before && receiver.inits === 0, `calls ${slack.calls.length - before}, inits ${receiver.inits}`);
  const env = { PATH: process.env.PATH, HOME: process.env.HOME, TMPDIR: process.env.TMPDIR || '/tmp', SLACK_BOT_TOKEN: TOKEN, SLACK_APP_TOKEN: 'e2e-fake-' + 'app-token' };
  const start = await run(MAIN, ['--config', files.autoConfig], env);
  check('switch, refused: main.js with the same config exits 1 before it opens any socket', start.code === 1 && /auto-post/i.test(start.stderr) && !/loopback-only: refused/.test(start.stderr) && slack.calls.length === before, JSON.stringify(start));

  // a temporary repository root whose charter allows it: an auto post reaches the fake Slack through the app's own client
  const allowedRoot = charterRoot(true, TEAM_A);
  try {
    const mark = slack.calls.length;
    const auto = new InjectingReceiver();
    createApp({ config: autoConfig, repoRoot: allowedRoot, receiver: auto, deps: { token: TOKEN, clientOptions: { slackApiUrl: slack.apiUrl, retryConfig: { retries: 0 } }, logger: silentLogger(), attachmentsRoot: path.join(tmp, 'att-auto'), session: { runClaude: numberedClaude() } } });
    await auto.send(messageBody(TEAM_A, { channel: A.help, user: A.asker, ts: '1800000400.000100', text: 'My printer will not print since this morning.' }));
    const posts = slack.calls.slice(mark).filter((c) => c.path === '/api/chat.postMessage');
    const [d] = new Outbox(autoConfig.stateDir).list();
    check('switch, allowed: with a charter that allows it, the draft was auto-posted to the fake Slack: the reply in the thread, the IT note in the IT channel', posts.length === 2 && posts[0].body.channel === A.help && posts[0].body.thread_ts === '1800000400.000100' && posts[0].body.text === asText(d.askerReply) && posts[1].body.channel === A.it && posts[0].authorization === `Bearer ${TOKEN}`, JSON.stringify({ posts: posts.map((c) => [c.body.channel, c.body.thread_ts]), problems: d && d.problems }));
    check('switch, allowed: the draft is recorded as posted by the owner\'s charter', d && d.status === 'posted' && d.history.at(-1).by === 'auto-post (owner charter)', JSON.stringify(d && d.history));
  } finally {
    fs.rmSync(allowedRoot, { recursive: true, force: true });
  }
}

// Code review r1 F6: the demo's total budget, run with --fake (src/fakes.js's session, no model), each run in a folder of
// its own. Wrong implementation it catches: --max-usd read with Number() alone, so "abc" or a missing value (NaN) or
// Infinity turns the budget off (spent plus a session's cap is never above NaN) and every thread runs a paid session; and
// a check that refuses every value, so the demo cannot run with a budget at all.
async function demoBudget(tmp) {
  const env = { PATH: process.env.PATH, HOME: process.env.HOME, TMPDIR: process.env.TMPDIR || '/tmp' };
  const notRefused = [];
  for (const value of [['abc'], ['Infinity'], ['0'], ['-1'], []]) {
    const out = fs.mkdtempSync(path.join(tmp, 'demo-'));
    const r = await run(REPLAY, ['--fake', out, '--max-usd', ...value], env, 20000);
    const wrote = fs.readdirSync(out).length;
    if (!(r.code === 1 && /--max-usd/.test(r.stderr) && wrote === 0)) notRefused.push(`${value[0] === undefined ? '(no value)' : value[0]}: ${JSON.stringify({ code: r.code, wrote, stdout: r.stdout.slice(-160) })}`);
  }
  check('the demo refuses a --max-usd that is not a number above 0 (abc, Infinity, 0, -1, no value) before it starts', notRefused.length === 0, notRefused.join('\n     '));
  const out = fs.mkdtempSync(path.join(tmp, 'demo-'));
  // 2 dollars: some sessions run (each fake one costs 0.12) and the rest are skipped, as each would pass the total
  const ok = await run(REPLAY, ['--fake', out, '--max-usd', '2'], env, 20000);
  const rows = ok.code === 0 ? JSON.parse(fs.readFileSync(path.join(out, 'rows.json'), 'utf8')) : null;
  check('the demo runs with --max-usd 2 and skips the sessions that would pass it', Boolean(rows) && rows.sessions.length > 0 && rows.skipped.length > 0, JSON.stringify({ code: ok.code, stderr: ok.stderr.slice(0, 200), sessions: rows && rows.sessions.length, skipped: rows && rows.skipped.length }));
}

async function main() {
  const watchdog = setTimeout(() => { process.stdout.write('FAIL the run did not finish within 120 seconds\n'); process.exit(1); }, 120000);
  watchdog.unref();
  const tmp = makeTempDir('aegis-slack-e2e-');
  const slack = await startFakeSlack({ teamId: TEAM_A });
  try {
    const files = setup(tmp);
    process.stdout.write('-- drafts, approval and posting --\n');
    const { drafts } = await draftsAndApproval(slack, files, tmp);
    process.stdout.write('-- a post whose answer is lost --\n');
    await droppedPost(files, drafts);
    process.stdout.write('-- the auto-post switch --\n');
    await autoPostSwitch(slack, files, tmp);
    process.stdout.write('-- the demo\'s budget --\n');
    await demoBudget(tmp);
    process.stdout.write('-- what the fake Slack received, in order --\n');
    for (const c of slack.calls) process.stdout.write(`${c.method} ${c.path.replace(/\/files\/.*/, '/files/<id>/<name>')}${c.body && c.body.channel ? ` channel ${c.body.channel}` : ''}${c.body && c.body.thread_ts ? ` thread ${c.body.thread_ts}` : ''}${c.authorization ? ' (with a token)' : ''}${c.body && c.body.text ? `: ${c.body.text.split('\n')[0].slice(0, 70)}` : ''}\n`);
  } catch (e) {
    check('the run finished without an error', false, e && e.stack);
  } finally {
    await slack.close();
    fs.rmSync(tmp, { recursive: true, force: true });
  }
  const failed = results.filter((r) => !r.ok).length;
  process.stdout.write(`${results.length} checks, ${results.length - failed} passed, ${failed} failed\n`);
  process.exitCode = failed ? 1 : 0;
}

main();
