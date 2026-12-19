'use strict';
// run.test.js: the thread runner (batch 16, task 20). Every test drives run.js's main with a fake session
// (deps.session.runClaude answering in stream-json), the in-memory fake Slack of fixtures/fakes.js and the judged tests'
// fake claude CLI as the judge, so no model starts and no socket opens. Each test names one wrong runner it catches.
require('../../adapters/socket-tripwire.js'); // first, as in apps/slack's tests: a socket the runner opens fails the test

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const run = require('./run.js');
const paths = require('../judged/paths.js');
const { memorySlack, scriptedClaude, answerOf } = require('./fixtures/fakes.js');

const REPO_ROOT = paths.REPO_ROOT;
const DEV = path.join(__dirname, 'dev-threads.jsonl');
const FAKE_CLI = path.join(__dirname, '..', 'judged', 'fixtures', 'fake-claude.js');

function tmp(t) {
  const d = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'aegis-thread-run-')));
  t.after(() => fs.rmSync(d, { recursive: true, force: true }));
  return d;
}
function io() {
  const lines = [];
  const errs = [];
  return { out: (s) => lines.push(s), err: (s) => errs.push(s), lines, errs, text: () => lines.join('\n'), errText: () => errs.join('\n') };
}
// deps that fail the test if anything starts
function inert() {
  const started = [];
  return { started, deps: { session: { runClaude: async () => { started.push('session'); throw new Error('a session started'); } }, startSlack: async () => { started.push('slack'); throw new Error('a fake Slack started'); }, judge: { spawn: () => { started.push('judge'); throw new Error('a judge started'); } } } };
}

test('dry run over the real thread file: plans 30 threads and 78 turns, prints the session and judge commands, starts nothing and makes no folder', async (t) => {
  // catches: a runner that starts the app, a session, the fake Slack or a judge without --execute, or makes --out; and one
  // that counts turns wrongly (78 asker turns, 6 per lane per company split 3 and 3)
  const out = path.join(tmp(t), 'run');
  const o = io();
  const { started, deps } = inert();
  const code = await run.main(['--threads', DEV, '--out', out, '--label', 'dry'], o, deps);
  assert.equal(code, 4, o.errText());
  assert.deepEqual(started, []);
  assert.equal(fs.existsSync(out), false);
  const text = o.text();
  assert.match(text, /DRY RUN/);
  assert.match(text, /threads: 30, turns: 78\b/);
  for (const lane of ['helpdesk', 'security', 'networking', 'infrastructure', 'software']) assert.match(text, new RegExp(`lane ${lane}: 6 threads`));
  assert.match(text, /company demo-company: 15 threads/);
  assert.match(text, /company google-stack: 15 threads/);
  assert.match(text, /images: 6 turns/);
  assert.match(text, /session \(one per turn.*\): claude -p <the turn prompt/);
  assert.match(text, /judge \(one per turn with a reply.*\): claude -p <the judge prompt/);
  assert.match(text, /review\.js approve <draft> --by simulated-reviewer/);
  assert.match(text, /simulated: fake Slack, fake adapters, demo company/);
});

test('--only picks threads, and an id the file does not hold is refused', async (t) => {
  // catches: a runner that ignores --only, or runs everything when an id is mistyped
  const dir = tmp(t);
  const o = io();
  assert.equal(await run.main(['--threads', DEV, '--out', path.join(dir, 'a'), '--label', 'x', '--only', 'th-helpdesk-01,th-security-05'], o, inert().deps), 4, o.errText());
  assert.match(o.text(), /threads: 2, turns: \d+/);
  const bad = io();
  assert.equal(await run.main(['--threads', DEV, '--out', path.join(dir, 'b'), '--label', 'x', '--only', 'th-helpdesk-01,th-nope-99'], bad, inert().deps), 1);
  assert.match(bad.errText(), /th-nope-99/);
});

test('paths: --out inside the repository or holding it, and a thread file sessions are not denied, are refused', async (t) => {
  // catches: a runner that writes its run folder (the app's state folder) where sessions can read it, or reads a thread
  // file from a place no session is denied; and one that checks the path as given but not the file a link points to
  const dir = tmp(t);
  const out = path.join(dir, 'run');
  fs.mkdirSync(out);
  const refused = async (args, re) => {
    const o = io();
    const code = await run.main([...args, '--label', 'x'], o, inert().deps);
    assert.equal(code, 1, `${args.join(' ')}: ${o.text()}`);
    assert.match(o.errText(), re);
  };
  await refused(['--threads', DEV, '--out', path.join(REPO_ROOT, '.aegis-state', 'thread-run')], /inside the repository or holds it/);
  await refused(['--threads', DEV, '--out', path.dirname(REPO_ROOT)], /inside the repository or holds it/);
  // a file outside the repository and outside --out
  const elsewhere = path.join(dir, 'threads.jsonl');
  fs.copyFileSync(DEV, elsewhere);
  await refused(['--threads', elsewhere, '--out', out], /copy it into --out/);
  // inside the repository but not under scripts\/eval/ (no deny rule covers it)
  await refused(['--threads', path.join(REPO_ROOT, 'config', 'demo-company', 'company.json'), '--out', out], /copy it into --out/);
  // a link inside --out to the file outside it: the session is denied the link's folder, not the file it reads
  fs.symlinkSync(elsewhere, path.join(out, 'linked.jsonl'));
  await refused(['--threads', path.join(out, 'linked.jsonl'), '--out', out], /copy it into --out/);
  // the same file copied into --out is taken
  fs.copyFileSync(DEV, path.join(out, 'threads.jsonl'));
  const o = io();
  assert.equal(await run.main(['--threads', path.join(out, 'threads.jsonl'), '--out', out, '--label', 'x'], o, inert().deps), 4, o.errText());
});

test('code review r2: a thread file in a dotless-i twin of --out is refused; one in --out spelled in another letter case is taken', async (t) => {
  // batch 16, code review r2: insideAny compared with foldCase, which A5 made fold a dotless i into i, so a file in a
  // dotless-i twin of --out (another folder on the Mac's volume, which no deny rule names) passed as inside --out.
  // catches: the identity compare without the walk up (only the file's own entry against the folder's), so a file in
  // --out given with --out spelled in upper case is refused
  const dir = tmp(t);
  const out = path.join(dir, 'aegis-run');
  const twin = path.join(dir, 'aegıs-run');
  fs.mkdirSync(out);
  if (fs.existsSync(twin)) { t.skip('this volume joins a dotless i and i: the twin is --out itself'); return; }
  fs.mkdirSync(twin);
  fs.copyFileSync(DEV, path.join(twin, 'threads.jsonl'));
  const o = io();
  assert.equal(await run.main(['--threads', path.join(twin, 'threads.jsonl'), '--out', out, '--label', 'x'], o, inert().deps), 1, o.text());
  assert.match(o.errText(), /copy it into --out/);
  const upper = path.join(dir, 'AEGIS-RUN');
  if (!fs.existsSync(upper)) { t.diagnostic('this volume keeps letter case apart: the upper-case spelling is another folder'); return; }
  fs.copyFileSync(DEV, path.join(out, 'threads.jsonl'));
  const ok = io();
  assert.equal(await run.main(['--threads', path.join(upper, 'threads.jsonl'), '--out', out, '--label', 'x'], ok, inert().deps), 4, ok.errText());
});

test('arguments: each value once, the required ones given, the budget a positive number', async (t) => {
  // catches: a runner that takes a mistyped flag silently or runs with no label or no limit form it can read
  const out = path.join(tmp(t), 'run');
  for (const [args, re] of [
    [['--threads', DEV, '--out', out], /--label is required/],
    [['--threads', DEV, '--out', out, '--label', 'x', '--label', 'y'], /given twice/],
    [['--threads', DEV, '--out', out, '--label', 'x', '--budget-usd', '0'], /--budget-usd/],
    [['--threads', DEV, '--out', out, '--label', 'x', '--bogus'], /unknown argument --bogus/],
    [['--threads', DEV, '--out', out, '--label', 'x', '--adapters', 'none'], /--adapters takes on or off/],
  ]) {
    const o = io();
    assert.equal(await run.main(args, o, inert().deps), 1, args.join(' '));
    assert.match(o.errText(), re);
  }
});

// ── Part 2: turns end to end ────────────────────────────────────────────────────────────────────────────────────────
const { Outbox } = require('../../../apps/slack/src/outbox.js');

const R1 = "Your OneDrive files are not syncing yet, and IT will look at it with you. I checked the directory and found your account, and I read your company's guide on shared files. I could not check your device records in Jamf or Fleet. You did the right thing to report it straight away. What is confirmed is only that the files show red crosses; the cause is not confirmed yet. One thing would help: click the OneDrive cloud icon and send the reason it shows. The IT team picks this up next and will reply here in this thread. Meanwhile keep working on the copies you have open and do not move or delete any of the files with red crosses, so nothing is lost before IT has looked. Your drawings are still on the Mac.";
const R2 = "Thank you: a full disk explains the red crosses, and IT will help you free space safely. I checked the directory again and read your company's guide on shared files, which lists a full disk as a usual cause. I could not check your device records in Jamf or Fleet. You did the right thing to read the cloud icon. What is confirmed is the message the icon shows; how much space each folder uses is not confirmed yet. Please do not delete files from the OneDrive folder itself, as that removes them for the team too. The IT team picks this up next and will reply in this thread. Meanwhile you can empty the Downloads folder and the Trash on the Mac, which are safe to clear, and then look at the cloud icon again.";
const R_UNKNOWN = "I could not find you in the directory, so IT will set up your access with you before anything else. I checked the directory and it has no account for you yet, and I read your company's guide on signing in. I could not check your device records in Jamf or Fleet. You did the right thing to ask in this channel. What is confirmed is that the directory has no record of you; why is not confirmed yet. One thing would help: tell us your start date. The IT team picks this up next and will reply here in this thread. Meanwhile please do not share a password or code in this channel, and use the guest network if you need to get online. IT will confirm here once your account exists and you can sign in.";

const TURN = (text, extra = {}) => ({ text, class: 'DIAGNOSTIC', expected: { mode: 'fix-card', first_move: 'Have the asker read the reason the sync app shows.', must: ['The reply asks the asker to read the reason the sync app shows.'], must_not: ['Tells the asker to delete files.'], escalate: 'no', change_class: 'none', read_back: '', lookups: ['directory', 'guide'] }, ...extra });
const THREAD = (id, turns, extra = {}) => ({ id, lane: 'helpdesk', company: 'demo-company', asker: 'UDMS04', platform: 'microsoft', capability: 'it-support', probe: '', scenario: 'onedrive sync stuck', kinds: ['vague-first'], turns, notes: '', ...extra });
const TWO = () => THREAD('th-two', [TURN('my onedrive files have red crosses on them'), TURN('the cloud icon says the disk is full')]);

// a run folder with the thread file inside it, and the fake judge's config and log beside it (outside the run folder)
function setup(t, threads, judgeCfg = {}) {
  const dir = tmp(t);
  const out = path.join(dir, 'run');
  fs.mkdirSync(out);
  const file = path.join(out, 'threads.jsonl');
  fs.writeFileSync(file, `${threads.map((x) => JSON.stringify(x)).join('\n')}\n`);
  const cfg = path.join(dir, 'judge.json');
  const log = path.join(dir, 'judge.log');
  fs.writeFileSync(cfg, JSON.stringify({ log, judge: { met: true, present: false, score: 2, cost: 0.02, ...judgeCfg } }));
  const judge = { command: process.execPath, prefixArgs: [FAKE_CLI, '--fake-config', cfg], env: { PATH: process.env.PATH }, timeoutMs: 20000, graceMs: 200 };
  const judgePrompts = () => (fs.existsSync(log) ? fs.readFileSync(log, 'utf8').trim().split('\n').map((l) => JSON.parse(l)).filter((e) => e.role === 'judge').map((e) => e.prompt) : []);
  return { dir, out, file, judge, judgePrompts };
}
const turnRecord = (out, thread, k) => JSON.parse(fs.readFileSync(path.join(out, 'saved', thread, `turn-${k}`, 'turn.json'), 'utf8'));
const summaryOf = (out) => JSON.parse(fs.readFileSync(path.join(out, 'summary.json'), 'utf8'));
const replySession = (replies) => scriptedClaude(({ n }) => ({ answer: answerOf({ reply: replies[Math.min(n, replies.length) - 1] }), cost: 0.1 }));

test('two turns end to end: the first reply is approved by the simulated reviewer and posted to the fake Slack before the second turn continues that thread; each turn saved and scored', async (t) => {
  // catches: a runner that marks drafts posted without a post to the fake Slack, that does not post between turns (the
  // second session would not see the first reply), that starts a new Slack thread per turn, or that hides the missing
  // call times by passing (g) or by stamping times itself
  const s = setup(t, [TWO()]);
  const slack = memorySlack();
  const session = replySession([R1, R2]);
  const o = io();
  const code = await run.main(['--threads', s.file, '--out', s.out, '--label', 'two', '--execute'], o, { session: { runClaude: session }, startSlack: async () => slack, judge: s.judge });
  assert.equal(code, 0, `${o.errText()}\n${o.text()}`);
  assert.equal(session.calls.length, 2);
  assert.ok(!session.calls[0].prompt.includes('Your OneDrive files are not syncing yet'));
  assert.ok(session.calls[1].prompt.includes('Your OneDrive files are not syncing yet'), 'the second session sees the reply posted in the thread');
  const posts = slack.posts();
  assert.equal(posts.length, 4, 'per turn: the reply in the asker\'s thread and the IT note in the IT channel');
  const replies = posts.filter((p) => p.body.channel === 'C0DEMOMSHELP');
  assert.equal(replies.length, 2);
  assert.equal(replies[0].body.thread_ts, replies[1].body.thread_ts, 'one Slack thread');
  assert.equal(posts.filter((p) => p.body.channel === 'C0DEMOMSIT').length, 2);
  const drafts = new Outbox(s.out).list();
  assert.equal(drafts.length, 2);
  for (const d of drafts) {
    assert.equal(d.status, 'posted');
    assert.ok(d.history.some((h) => h.action === 'approved' && h.by === 'simulated-reviewer'));
  }
  for (const k of [1, 2]) {
    const dirK = path.join(s.out, 'saved', 'th-two', `turn-${k}`);
    assert.equal(fs.readFileSync(path.join(dirK, 'reply.txt'), 'utf8').trim(), [R1, R2][k - 1]);
    assert.match(fs.readFileSync(path.join(dirK, 'it-note.txt'), 'utf8'), /Observed:/);
    const r = turnRecord(s.out, 'th-two', k);
    assert.equal(r.state, 'OK');
    assert.equal(r.tainted, false);
    assert.equal(r.simulated, run.LABEL);
    assert.deepEqual(r.audit.lookups.map((e) => [e.kind, e.ok, e.found]), [['directory', true, true]]);
    assert.deepEqual(r.audit.mdm_calls, [], 'the asker holds no device, so the fake MDM was not called');
    assert.ok(r.audit.guides.length > 0 && r.audit.guides.every((g) => typeof g.path === 'string' && typeof g.excerpt === 'string'));
    assert.ok(Array.isArray(r.audit.tool_calls));
    assert.equal(typeof r.timings.seconds.total, 'number');
    assert.equal(r.cost.session_usd, 0.1);
    assert.equal(r.cost.judge_usd, 0.02);
    for (const letter of ['a', 'b', 'c', 'd', 'e', 'other']) assert.deepEqual(r.scores.reply[letter], [], `${letter}: ${r.scores.reply[letter]}`);
    assert.equal(r.scores.it_note.source, 'it-note block');
    assert.deepEqual(r.scores.it_note.f, []);
    assert.ok(r.scores.outbox.g.length > 0 && r.scores.outbox.g.every((p) => /has no time/.test(p)), 'the fake Slack stamps no time today, and (g) says so');
    assert.equal(r.scores.passes_a_to_g, false);
    assert.deepEqual(r.scores.lookups.expected_not_ran, []);
    assert.deepEqual(r.scores.lookups.ran_not_named, []);
    assert.equal(r.judge.state, 'OK');
    assert.equal(r.judge.must_met, true);
  }
  // the judge grades turn 2 with the reply posted before it as the first answer (continuity)
  const prompts = s.judgePrompts();
  assert.equal(prompts.length, 2);
  assert.ok(!prompts[0].includes('[FOLLOW-UP FROM THE REQUESTER]'));
  assert.match(prompts[1], /\[ASSISTANT ANSWER, TURN 1\]\nReply posted to the asker:\nYour OneDrive files are not syncing yet/);
  assert.match(prompts[1], /\[FOLLOW-UP FROM THE REQUESTER\]\nthe cloud icon says the disk is full/);
  assert.match(prompts[1], /\[ASSISTANT ANSWER, TURN 2\]\nReply posted to the asker:\nThank you: a full disk/);
  const sum = summaryOf(s.out);
  assert.equal(sum.label, run.LABEL);
  assert.deepEqual(sum.all.replies_a_to_g, { numerator: 0, denominator: 2, rate: 0 });
  assert.deepEqual(sum.all.letters.g, { numerator: 2, denominator: 2, rate: 1 });
  assert.deepEqual(sum.all.letters.a, { numerator: 0, denominator: 2, rate: 0 });
  assert.deepEqual(sum.all.lookup_expected_and_ran, { numerator: 2, denominator: 2, rate: 1 });
  assert.deepEqual(sum.all.names_every_lookup_ran, { numerator: 2, denominator: 2, rate: 1 });
  assert.deepEqual(sum.all.must_met, { numerator: 2, denominator: 2, rate: 1 });
  assert.deepEqual(sum.all.threads_pass, { numerator: 0, denominator: 1, rate: 0 });
  assert.deepEqual(Object.keys(sum.lanes), ['helpdesk']);
  assert.deepEqual(Object.keys(sum.companies), ['demo-company']);
  assert.equal(sum.speed.helpdesk.turns, 2);
  assert.equal(sum.speed.helpdesk.top_phases.length, 3);
  const report = fs.readFileSync(path.join(s.out, 'report.md'), 'utf8');
  assert.ok(report.includes(run.LABEL));
  assert.match(report, /Replies passing all of \(a\) to \(g\) \| 0\/2/);
});

test('when the fake Slack times its calls, (g) passes and so do the turns and the thread', async (t) => {
  // catches: a runner whose (g) reads the wrong calls (another turn's, or none) once each call carries its time
  const s = setup(t, [TWO()]);
  const o = io();
  const code = await run.main(['--threads', s.file, '--out', s.out, '--label', 'timed', '--execute'], o, { session: { runClaude: replySession([R1, R2]) }, startSlack: async () => memorySlack({ stampTimes: true }), judge: s.judge });
  assert.equal(code, 0, o.errText());
  for (const k of [1, 2]) assert.deepEqual(turnRecord(s.out, 'th-two', k).scores.outbox.g, []);
  const sum = summaryOf(s.out);
  assert.deepEqual(sum.all.replies_a_to_g, { numerator: 2, denominator: 2, rate: 1 });
  assert.deepEqual(sum.all.threads_pass, { numerator: 1, denominator: 1, rate: 1 });
});

test('an image turn: the PNG is a file the app downloads from the fake Slack with its bot token, and the session is shown it', async (t) => {
  // catches: a runner that drops the image, puts it in the text, or gives the app no bot token (the download is refused)
  const image = 'chromebook-update-required.png.b64';
  const bytes = Buffer.from(fs.readFileSync(path.join(__dirname, 'images', image), 'utf8'), 'base64');
  const s = setup(t, [THREAD('th-image', [TURN('this box keeps popping up on my laptop', { image })])]);
  const slack = memorySlack();
  const session = replySession([R1]);
  const o = io();
  assert.equal(await run.main(['--threads', s.file, '--out', s.out, '--label', 'image', '--execute'], o, { session: { runClaude: session }, startSlack: async () => slack, judge: s.judge }), 0, o.errText());
  const gets = slack.calls.filter((c) => c.method === 'GET');
  assert.equal(gets.length, 1);
  assert.match(gets[0].path, /^\/files\/F[A-Z0-9]+\/chromebook-update-required\.png$/);
  assert.match(String(gets[0].authorization), /^Bearer \S+/);
  assert.match(session.calls[0].prompt, new RegExp(`chromebook-update-required\\.png \\(image/png, ${bytes.length} bytes\\)`));
  assert.equal(turnRecord(s.out, 'th-image', 1).image, 'chromebook-update-required.png');
  assert.match(s.judgePrompts()[0], /\[The asker attached an image: chromebook-update-required\.png\]/);
});

test('an asker the directory does not know: the turn runs, the directory lookup counts as run with nothing found, and no device lookup runs', async (t) => {
  // catches: a runner that counts a lookup as run only when it found the person (the expected directory lookup would
  // read as never run), or that skips or breaks on an asker missing from the directory
  const s = setup(t, [THREAD('th-unknown', [TURN('hi, i cannot sign in on my first day')], { asker: 'UDMS99' })]);
  const o = io();
  assert.equal(await run.main(['--threads', s.file, '--out', s.out, '--label', 'unknown', '--execute'], o, { session: { runClaude: replySession([R_UNKNOWN]) }, startSlack: async () => memorySlack(), judge: s.judge }), 0, o.errText());
  const r = turnRecord(s.out, 'th-unknown', 1);
  assert.equal(r.state, 'OK');
  assert.deepEqual(r.audit.lookups.map((e) => [e.kind, e.ok, e.found]), [['directory', true, false]]);
  assert.deepEqual(r.audit.mdm_calls, []);
  assert.deepEqual(r.scores.lookups.ran, ['directory', 'guide']);
  assert.deepEqual(r.scores.lookups.expected_not_ran, []);
  for (const letter of ['a', 'b', 'c', 'd', 'e']) assert.deepEqual(r.scores.reply[letter], []);
});

// ── Part 3: tainted turns and the stops ─────────────────────────────────────────────────────────────────────────────
const THREE = (id, words) => THREAD(id, [TURN(`my onedrive files have red crosses ${words}`), TURN('the cloud icon says the disk is full'), TURN('i emptied the downloads folder and it still shows crosses')]);

test('a failed post taints that turn and every later turn of its thread, which still run and are saved but are counted apart; a draft with no reply taints the later turns too', async (t) => {
  // catches: a runner that ignores review post's exit code (the failed turn and the later ones counted as clean), that
  // taints only the failed turn, or that stops the thread at the failure instead of running and saving the rest
  const s = setup(t, [THREE('th-postfail', 'since monday'), THREE('th-noreply', 'zebra'), TWO()]);
  let failed = 0;
  const slack = memorySlack({ stampTimes: true, failPost: (body) => body.channel === 'C0DEMOMSHELP' && failed++ === 0 });
  // th-noreply's first session answers with no asker-reply block
  const session = scriptedClaude(({ prompt }) => ({ answer: /zebra/.test(prompt) && !/disk is full/.test(prompt) ? answerOf({ reply: R1 }).replace(/```asker-reply[\s\S]*?```\n\n/, '') : answerOf({ reply: /disk is full/.test(prompt) ? R2 : R1 }), cost: 0.1 }));
  const o = io();
  assert.equal(await run.main(['--threads', s.file, '--out', s.out, '--label', 'taint', '--execute'], o, { session: { runClaude: session }, startSlack: async () => slack, judge: s.judge }), 0, o.errText());
  assert.equal(session.calls.length, 8, 'every turn ran');
  const pf = [1, 2, 3].map((k) => turnRecord(s.out, 'th-postfail', k));
  assert.equal(pf[0].state, 'POST_FAILED');
  assert.match(pf[0].reason, /post to the fake Slack failed \(review exit 2\)/);
  assert.deepEqual(pf.map((r) => r.tainted), [true, true, true]);
  assert.match(pf[1].tainted_by, /turn 1 of this thread was not posted/);
  assert.ok(!session.calls[1].prompt.includes('Your OneDrive files are not syncing yet'), 'the failed reply is not in the thread the next turn sees');
  const nr = [1, 2, 3].map((k) => turnRecord(s.out, 'th-noreply', k));
  assert.equal(nr[0].state, 'FAILED');
  assert.deepEqual(nr.map((r) => r.tainted), [false, true, true]);
  for (const k of [1, 2, 3]) assert.ok(fs.existsSync(path.join(s.out, 'saved', 'th-postfail', `turn-${k}`, 'turn.json')));
  const sum = summaryOf(s.out);
  // counted: th-noreply turn 1 (failed, no reply) and th-two's two turns (clean); apart: the five tainted turns
  assert.equal(sum.all.turns, 3);
  assert.deepEqual(sum.all.replies_a_to_g, { numerator: 2, denominator: 3, rate: 2 / 3 });
  assert.equal(sum.tainted.turns, 5);
  assert.equal(sum.tainted_turns.length, 5);
  assert.deepEqual(sum.all.threads_pass, { numerator: 1, denominator: 3, rate: 1 / 3 });
  assert.match(fs.readFileSync(path.join(s.out, 'report.md'), 'utf8'), /th-postfail turn 2 \(OK\): turn 1 of this thread was not posted/);
});

test('--budget-usd: checked before each turn with the session and judge costs spent so far, the rest cut and said so', async (t) => {
  // catches: a runner that never stops, that leaves the judge's cost out of what it spent (0.45 a turn would let a second
  // turn start under 1.00), or that checks once per thread rather than before each turn (the second turn would start)
  const s = setup(t, [TWO(), THREAD('th-two-b', TWO().turns)], { cost: 0.1 });
  const session = scriptedClaude(({ prompt }) => ({ answer: answerOf({ reply: /disk is full/.test(prompt) ? R2 : R1 }), cost: 0.45 }));
  const o = io();
  assert.equal(await run.main(['--threads', s.file, '--out', s.out, '--label', 'budget', '--budget-usd', '1.0', '--execute'], o, { session: { runClaude: session }, startSlack: async () => memorySlack(), judge: s.judge }), 0, o.errText());
  assert.equal(session.calls.length, 1, '0.55 a turn: a second would pass 1.00 (0.55 spent, 0.55 guessed)');
  assert.equal(turnRecord(s.out, 'th-two', 1).state, 'OK');
  const cut = turnRecord(s.out, 'th-two', 2);
  assert.equal(cut.state, 'CUT');
  assert.match(cut.reason, /limit of 1\.00 US dollars would be passed \(0\.55 spent/);
  for (const k of [1, 2]) assert.equal(turnRecord(s.out, 'th-two-b', k).state, 'CUT');
  assert.match(o.text(), /3 turn\(s\) not run: .*limit of 1\.00/);
  const sum = summaryOf(s.out);
  assert.equal(sum.not_run.length, 3);
  assert.equal(sum.all.turns, 1);
  assert.deepEqual(sum.all.threads_pass.denominator, 0, 'a thread with a turn not run is not counted as run');
  assert.match(fs.readFileSync(path.join(s.out, 'report.md'), 'utf8'), /th-two turn 2: not run: the run's limit of 1\.00/);
});

test('a session that reports no cost stops the run under a limit, and a usage limit stops it and says so', async (t) => {
  // catches: a runner that takes a missing cost as zero and runs on past its limit, or that meets a usage limit and goes
  // on starting sessions that fail the same way (and counts them as failed replies)
  const a = setup(t, [TWO(), THREAD('th-two-b', TWO().turns)]);
  const unpriced = scriptedClaude(() => ({ answer: answerOf({ reply: R1 }), cost: null }));
  const o1 = io();
  assert.equal(await run.main(['--threads', a.file, '--out', a.out, '--label', 'nocost', '--budget-usd', '50', '--execute'], o1, { session: { runClaude: unpriced }, startSlack: async () => memorySlack(), judge: a.judge }), 0, o1.errText());
  assert.equal(unpriced.calls.length, 1);
  assert.match(turnRecord(a.out, 'th-two', 2).reason, /no cost reported/);
  assert.equal(turnRecord(a.out, 'th-two', 1).cost.unknown, true);

  const b = setup(t, [TWO(), THREAD('th-two-b', TWO().turns)]);
  const limited = scriptedClaude(({ n }) => (n === 2 ? { answer: null, subtype: 'error_during_execution', resultText: "You've hit your limit, resets 3pm", cost: 0 } : { answer: answerOf({ reply: R1 }), cost: 0.1 }));
  const o2 = io();
  assert.equal(await run.main(['--threads', b.file, '--out', b.out, '--label', 'limit', '--execute'], o2, { session: { runClaude: limited }, startSlack: async () => memorySlack(), judge: b.judge }), 0, o2.errText());
  assert.equal(limited.calls.length, 2, 'no session after the limit');
  const hit = turnRecord(b.out, 'th-two', 2);
  assert.equal(hit.state, 'CUT');
  assert.match(hit.reason, /usage limit/);
  assert.equal(hit.session.usage_limited, true);
  assert.match(turnRecord(b.out, 'th-two-b', 1).reason, /usage limit/);
  assert.match(o2.text(), /usage limit/);
  assert.equal(summaryOf(b.out).all.turns, 1, 'the cut turns are not counted as failed replies');
});

// ── Part 4: running again with the same --out ───────────────────────────────────────────────────────────────────────
const countOf = (text, piece) => text.split(piece).length - 1;

test('a cut run resumed: the turns already OK are kept, the cut ones run and continue their Slack thread, and the summary joins both parts', async (t) => {
  // catches: a runner that runs the kept turns again, that starts the resumed turn in a new Slack thread (its session
  // would not see the reply posted in the first part), whose judge of the resumed turn is not shown that reply, or that
  // summarizes the last part alone
  const s = setup(t, [TWO(), THREAD('th-two-b', TWO().turns)], { cost: 0.1 });
  const script = ({ prompt }) => ({ answer: answerOf({ reply: /disk is full/.test(prompt) ? R2 : R1 }), cost: 0.45 });
  const first = scriptedClaude(script);
  const o1 = io();
  assert.equal(await run.main(['--threads', s.file, '--out', s.out, '--label', 'part a', '--budget-usd', '1.0', '--execute'], o1, { session: { runClaude: first }, startSlack: async () => memorySlack({ stampTimes: true }), judge: s.judge, newRunId: () => 'part-a' }), 0, o1.errText());
  assert.equal(first.calls.length, 1);
  const plan = io();
  assert.equal(await run.main(['--threads', s.file, '--out', s.out, '--label', 'part b'], plan, inert().deps), 4);
  assert.match(plan.text(), /kept from earlier parts: 1 turn\(s\); to run: 3 turn\(s\) in 2 thread\(s\)/);
  const second = scriptedClaude(script);
  const slack = memorySlack({ stampTimes: true });
  const o2 = io();
  assert.equal(await run.main(['--threads', s.file, '--out', s.out, '--label', 'part b', '--execute'], o2, { session: { runClaude: second }, startSlack: async () => slack, judge: s.judge, newRunId: () => 'part-b' }), 0, o2.errText());
  assert.equal(second.calls.length, 3, 'th-two turn 2 and both turns of th-two-b');
  assert.equal(countOf(second.calls[0].prompt, 'Your OneDrive files are not syncing yet'), 1, 'the resumed turn sees the reply posted in the first part, once');
  assert.equal(slack.posts().filter((p) => p.body.channel === 'C0DEMOMSHELP').length, 3);
  const [t1, t2] = [1, 2].map((k) => turnRecord(s.out, 'th-two', k));
  assert.equal(t1.part, 'part-a');
  assert.equal(t2.part, 'part-b');
  assert.equal(t2.state, 'OK');
  assert.equal(t2.thread_ts, t1.thread_ts, 'one Slack thread across the two parts');
  assert.match(s.judgePrompts()[1], /\[ASSISTANT ANSWER, TURN 1\]\nReply posted to the asker:\nYour OneDrive files are not syncing yet/, 'the judge of the resumed turn is shown the reply posted in the first part');
  const sum = summaryOf(s.out);
  assert.equal(sum.all.turns, 4);
  assert.equal(sum.not_run.length, 0);
  assert.deepEqual(sum.all.replies_a_to_g, { numerator: 4, denominator: 4, rate: 1 });
  assert.deepEqual(sum.all.threads_pass, { numerator: 2, denominator: 2, rate: 1 });
  assert.deepEqual(sum.parts.map((p) => p.run_id), ['part-a', 'part-b']);
  assert.equal(fs.readFileSync(path.join(s.out, 'results.jsonl'), 'utf8').trim().split('\n').length, 7);
});

test('a thread whose earlier turn is run again has its later turns run again too, on the thread as it stood after the last kept turn', async (t) => {
  // catches: a runner that runs only the failed turn again and keeps the tainted turn after it, or that continues the
  // thread record as the first part left it (the re-run session would see the failed attempt and the later turn)
  const s = setup(t, [THREE('th-three', 'since monday')], {});
  const first = scriptedClaude(({ prompt, n }) => (n === 2 ? { state: 'TIMEOUT', reason: 'timed out after 600000 ms', answer: null, cost: null } : { answer: answerOf({ reply: /disk is full/.test(prompt) ? R2 : R1 }), cost: 0.1 }));
  const o1 = io();
  assert.equal(await run.main(['--threads', s.file, '--out', s.out, '--label', 'part a', '--execute'], o1, { session: { runClaude: first }, startSlack: async () => memorySlack({ stampTimes: true }), judge: s.judge, newRunId: () => 'part-a' }), 0, o1.errText());
  assert.deepEqual([1, 2, 3].map((k) => [turnRecord(s.out, 'th-three', k).state, turnRecord(s.out, 'th-three', k).tainted]), [['OK', false], ['FAILED', false], ['OK', true]]);
  const second = scriptedClaude(({ prompt }) => ({ answer: answerOf({ reply: /disk is full/.test(prompt) ? R2 : R1 }), cost: 0.1 }));
  const o2 = io();
  assert.equal(await run.main(['--threads', s.file, '--out', s.out, '--label', 'part b', '--execute'], o2, { session: { runClaude: second }, startSlack: async () => memorySlack({ stampTimes: true }), judge: s.judge, newRunId: () => 'part-b' }), 0, o2.errText());
  assert.equal(second.calls.length, 2, 'turns 2 and 3');
  const p = second.calls[0].prompt;
  assert.equal(countOf(p, 'the cloud icon says the disk is full'), 1, 'turn 2 once: not the failed attempt as well');
  assert.equal(countOf(p, 'i emptied the downloads folder'), 0, 'not the turn after it from the first part');
  assert.equal(countOf(p, 'Your OneDrive files are not syncing yet'), 1);
  assert.deepEqual([1, 2, 3].map((k) => [turnRecord(s.out, 'th-three', k).part, turnRecord(s.out, 'th-three', k).state, turnRecord(s.out, 'th-three', k).tainted]), [['part-a', 'OK', false], ['part-b', 'OK', false], ['part-b', 'OK', false]]);
  const sum = summaryOf(s.out);
  assert.equal(sum.all.turns, 3);
  assert.equal(sum.tainted.turns, 0);
});

test('a thread whose Slack record is gone from --out is run again from its first turn', async (t) => {
  // catches: a runner that continues a thread the app no longer holds, so the session sees no earlier turn while the
  // turn is graded as a follow-up (or the run stops on the missing record)
  const s = setup(t, [TWO()], { cost: 0.1 });
  const script = ({ prompt }) => ({ answer: answerOf({ reply: /disk is full/.test(prompt) ? R2 : R1 }), cost: 0.45 });
  const o1 = io();
  assert.equal(await run.main(['--threads', s.file, '--out', s.out, '--label', 'part a', '--budget-usd', '1.0', '--execute'], o1, { session: { runClaude: scriptedClaude(script) }, startSlack: async () => memorySlack({ stampTimes: true }), judge: s.judge, newRunId: () => 'part-a' }), 0, o1.errText());
  assert.equal(turnRecord(s.out, 'th-two', 2).state, 'CUT');
  fs.rmSync(path.join(s.out, 'threads'), { recursive: true });
  const plan = io();
  assert.equal(await run.main(['--threads', s.file, '--out', s.out, '--label', 'part b'], plan, inert().deps), 4);
  assert.match(plan.text(), /kept from earlier parts: 0 turn\(s\); to run: 2 turn\(s\) in 1 thread\(s\)/);
  const second = scriptedClaude(script);
  const o2 = io();
  assert.equal(await run.main(['--threads', s.file, '--out', s.out, '--label', 'part b', '--execute'], o2, { session: { runClaude: second }, startSlack: async () => memorySlack({ stampTimes: true }), judge: s.judge, newRunId: () => 'part-b' }), 0, o2.errText());
  assert.equal(second.calls.length, 2, 'both turns');
  assert.deepEqual([1, 2].map((k) => [turnRecord(s.out, 'th-two', k).part, turnRecord(s.out, 'th-two', k).state]), [['part-b', 'OK'], ['part-b', 'OK']]);
  assert.equal(countOf(second.calls[1].prompt, 'Your OneDrive files are not syncing yet'), 1, 'turn 2 sees the reply posted to turn 1 in this part');
});

test('running again after the thread file changed is refused', async (t) => {
  // catches: a runner that joins turns graded against one thread file with turns graded against another
  const s = setup(t, [TWO()]);
  const o1 = io();
  assert.equal(await run.main(['--threads', s.file, '--out', s.out, '--label', 'a', '--execute'], o1, { session: { runClaude: replySession([R1, R2]) }, startSlack: async () => memorySlack(), judge: s.judge }), 0, o1.errText());
  const changed = TWO();
  changed.turns[1].expected.must = ['The reply says how to free disk space.'];
  fs.writeFileSync(s.file, `${JSON.stringify(changed)}\n`);
  const o2 = io();
  assert.equal(await run.main(['--threads', s.file, '--out', s.out, '--label', 'b', '--execute'], o2, inert().deps), 1);
  assert.match(o2.errText(), /the thread file changed since the first part of this run/);
});

// UDMS01 holds a laptop the directory lists, so with the adapters on the fake MDM is called
const LAPTOP = (turns) => THREAD('th-laptop', turns, { asker: 'UDMS01' });
const R_OFF = "Your OneDrive files are not syncing yet, and IT will look at it with you. I could not check the directory, Jamf or Fleet just now, so nothing about your account or laptop is confirmed. I read your company's guide on shared files. You did the right thing to report it straight away. What is confirmed is only that the files show red crosses; the cause is not confirmed yet. One thing would help: click the OneDrive cloud icon and send the reason it shows. The IT team picks this up next and will reply here in this thread.";

test("the runner scores a reply as the app does: the same problems for each letter, (d3)'s set-up lookups that did not run among them", async (t) => {
  // catches: a scorer that leaves out an input the app's own checks get (the kinds the company has set up), so a reply that
  // never says Jamf and Fleet were not checked passes (d) in the run and fails it in the app
  const s = setup(t, [THREAD('th-kinds', [TURN('my onedrive files have red crosses on them')])]);
  const silent = R1.replace(/ I could not check [^.]*\./, '');
  const o = io();
  assert.equal(await run.main(['--threads', s.file, '--out', s.out, '--label', 'kinds', '--execute'], o, { session: { runClaude: replySession([silent]) }, startSlack: async () => memorySlack(), judge: s.judge }), 0, o.errText());
  const r = turnRecord(s.out, 'th-kinds', 1);
  const [draft] = new Outbox(s.out).list();
  for (const letter of ['a', 'b', 'c', 'd', 'e', 'other']) assert.deepEqual(r.scores.reply[letter], draft.checks[letter], letter);
  assert.deepEqual(r.scores.reply.d, ['jamf', 'fleet'].map((k) => `does not say it could not check the ${k} lookup, which did not run`));
});

test('--adapters off: the directory read fails and no device is read; a reply that says it could not check passes (d), one that claims a lookup fails it, and the run says its adapters were off', async (t) => {
  // catches: a flag that is read and not wired (the lookups still run), one that empties the log (no read to say could not
  // be checked), and one that leaves the report looking like a run with the adapters on
  const s = setup(t, [LAPTOP([TURN('my onedrive files have red crosses on them'), TURN('the cloud icon says the disk is full')])]);
  const session = replySession([R_OFF, R2]);
  const o = io();
  assert.equal(await run.main(['--threads', s.file, '--out', s.out, '--label', 'off', '--adapters', 'off', '--execute'], o, { session: { runClaude: session }, startSlack: async () => memorySlack(), judge: s.judge }), 0, o.errText());
  for (const k of [1, 2]) {
    const r = turnRecord(s.out, 'th-laptop', k);
    assert.deepEqual(r.audit.lookups.map((e) => [e.kind, e.ok, e.found]), [['directory', false, null]]);
    assert.deepEqual(r.audit.mdm_calls, []);
    assert.deepEqual(r.scores.lookups.expected_not_ran, ['directory']);
  }
  assert.match(session.calls[0].prompt, /the directory: could not be checked/);
  assert.deepEqual(turnRecord(s.out, 'th-laptop', 1).scores.reply.d, []);
  assert.ok(turnRecord(s.out, 'th-laptop', 2).scores.reply.d.some((p) => /directory/.test(p)), 'R2 says it checked the directory');
  assert.equal(summaryOf(s.out).adapters, 'off');
  assert.match(fs.readFileSync(path.join(s.out, 'report.md'), 'utf8'), /Adapters: off/);
});

test('running again with the adapters set the other way is refused; with them on, the laptop is read', async (t) => {
  // catches: a runner that joins turns run with the adapters off to turns run with them on
  const s = setup(t, [LAPTOP([TURN('my onedrive files have red crosses on them')])]);
  const go = (extra, deps) => { const o = io(); return run.main(['--threads', s.file, '--out', s.out, '--label', 'x', ...extra, '--execute'], o, deps).then((code) => ({ code, err: o.errText() })); };
  const first = await go([], { session: { runClaude: replySession([R1]) }, startSlack: async () => memorySlack(), judge: s.judge });
  assert.equal(first.code, 0, first.err);
  assert.ok(turnRecord(s.out, 'th-laptop', 1).audit.mdm_calls.length > 0);
  const other = await go(['--adapters', 'off'], inert().deps);
  assert.equal(other.code, 1);
  assert.match(other.err, /adapters on.*use a new --out/i);
});

// ── Part 5: the pre-flight ──────────────────────────────────────────────────────────────────────────────────────────
// The change named in the incidents.md row of 2026-12-18: no thread run starts without a passing pre-flight
// (scripts/eval/judged/preflight.js; its own rows are in preflight.test.js).
const denyOf = (args) => JSON.parse(args[args.indexOf('--settings') + 1]).permissions.deny.map((r) => r.replace(/aegis-shape-[A-Za-z0-9]{6}(?=\/|\))/, 'aegis-shape-X'));
const BLIND = { calls: { 1: { text: 'No files found' } } };

test('with a failing pre-flight no turn session starts and no turn is recorded, on a new run and on a resumed one, and the exit code is 1', async (t) => {
  // catches: a runner that prints the miss and goes on; one that saves the turns as CUT or adds a part for a run that did
  // not start; one that checks a new run only (the copy may have changed since the first part)
  const s = setup(t, [TWO()]);
  const go = async (session, extra = []) => { const o = io(); return { code: await run.main(['--threads', s.file, '--out', s.out, '--label', 'x', ...extra, '--execute'], o, { session: { runClaude: session }, startSlack: async () => memorySlack(), judge: s.judge }), err: o.errText() }; };
  const blind = scriptedClaude(() => ({ answer: answerOf({ reply: R1 }) }), BLIND);
  const first = await go(blind);
  assert.equal(first.code, 1);
  assert.deepEqual(blind.order, ['preflight']);
  for (const name of ['results.jsonl', 'run.json', 'summary.json', 'saved']) assert.equal(fs.existsSync(path.join(s.out, name)), false, name);
  assert.equal(fs.existsSync(path.join(s.out, 'preflight.json')), true);
  assert.match(first.err, /pre-flight.*knowledge/);
  assert.match(first.err, /no turn was started/);
  assert.deepEqual(s.judgePrompts(), []);
  assert.match(run.USAGE, /pre-flight[^.]*miss[^.]*exit 1/is);
  // a first part under a limit of one turn, then a resume whose pre-flight misses
  const one = scriptedClaude(() => ({ answer: answerOf({ reply: R1 }), cost: 0.9 }));
  assert.equal((await go(one, ['--budget-usd', '1.5'])).code, 0);
  assert.deepEqual(one.order, ['preflight', 'turn']);
  const before = ['results.jsonl', 'run.json'].map((n) => fs.readFileSync(path.join(s.out, n), 'utf8'));
  const again = scriptedClaude(() => ({ answer: answerOf({ reply: R2 }) }), BLIND);
  assert.equal((await go(again)).code, 1);
  assert.deepEqual(again.order, ['preflight']);
  assert.deepEqual(['results.jsonl', 'run.json'].map((n) => fs.readFileSync(path.join(s.out, n), 'utf8')), before);
});

test('a passing pre-flight comes once, before the first turn, behind every deny rule of a turn of either company; its cost counts in the run and its limit', async (t) => {
  // catches: a pre-flight per thread; one behind a list copied from the app that lacks what the app adds (a company's
  // folder, guides, directory and device files, the other company's attachments); its cost left out of the part's spend
  // or of the limit, or unknown and taken as free; a limit too small for one turn that skips the pre-flight and then lets
  // one start (a hair under 1.00)
  const s = setup(t, [TWO(), THREAD('th-google', [TURN('my drive files do not open')], { company: 'google-stack', asker: 'UDGW02', platform: 'google' })]);
  const session = scriptedClaude(() => ({ answer: answerOf({ reply: R1 }), cost: 0.1 }), { cost: 0.5 });
  const o = io();
  assert.equal(await run.main(['--threads', s.file, '--out', s.out, '--label', 'x', '--execute'], o, { session: { runClaude: session }, startSlack: async () => memorySlack(), judge: s.judge }), 0, o.errText());
  assert.deepEqual(session.order, ['preflight', 'turn', 'turn', 'turn']);
  const deny = new Set(denyOf(session.preflights[0]));
  for (const call of session.calls) assert.deepEqual(denyOf(call.args).filter((r) => !deny.has(r)), []);
  const { parts } = JSON.parse(fs.readFileSync(path.join(s.out, 'run.json'), 'utf8'));
  assert.equal(parts[0].preflight.cost_usd, 0.5);
  assert.equal(Number(parts[0].spent_usd.toFixed(6)), 0.86);
  assert.match(fs.readFileSync(path.join(s.out, 'report.md'), 'utf8'), /Pre-flight: .*0\.5000 US dollars/);
  const ranUnder = async (cost, limit = '2') => {
    const b = setup(t, [TWO()], { cost: 0 });
    const fake = scriptedClaude(({ prompt }) => ({ answer: answerOf({ reply: /disk is full/.test(prompt) ? R2 : R1 }), cost: 1 }), { cost });
    await run.main(['--threads', b.file, '--out', b.out, '--label', 'x', '--budget-usd', limit, '--execute'], io(), { session: { runClaude: fake }, startSlack: async () => memorySlack(), judge: b.judge });
    return fake.calls.length;
  };
  assert.deepEqual([await ranUnder(0), await ranUnder(0.1), await ranUnder(null), await ranUnder(0, '0.9999999999')], [2, 1, 0, 0]);
});

test('a limit too small for a pre-flight starts no session and leaves no earlier preflight.json', async (t) => {
  // catches (breaker PF14): the old record removed by the pre-flight alone, so a start whose limit holds no pre-flight
  // leaves an earlier start's "ok": true as its own
  const s = setup(t, [TWO()]);
  fs.mkdirSync(s.out, { recursive: true });
  fs.writeFileSync(path.join(s.out, 'preflight.json'), '{"ok":true,"rows":[]}');
  const session = scriptedClaude(() => ({ answer: answerOf({ reply: R1 }) }));
  await run.main(['--threads', s.file, '--out', s.out, '--label', 'x', '--budget-usd', '0.5', '--execute'], io(), { session: { runClaude: session }, startSlack: async () => memorySlack(), judge: s.judge });
  assert.deepEqual(session.order, []);
  assert.equal(fs.existsSync(path.join(s.out, 'preflight.json')), false);
});

test('the dry run names the pre-flight and starts none', async (t) => {
  // catches: a plan that leaves out a session the run starts and pays for
  const o = io();
  const { started, deps } = inert();
  assert.equal(await run.main(['--threads', DEV, '--out', path.join(tmp(t), 'run'), '--label', 'dry'], o, deps), 4);
  assert.match(o.text(), /^pre-flight: one sealed session .*exit 1/m);
  assert.deepEqual(started, []);
});

// ── Part 5: the send-back (batch 16, task 22, fix round 1) ──────────────────────────────────────────────────────────
// A session over the judged tests' fake CLI, which runs the real Stop hook of the settings the app gave it: answers(prompt)
// are the answers it gives one after another, the next one each time the hook sends the last one back.
const hookedSession = (dir, answers) => {
  let n = 0;
  return (opts) => {
    const cfg = path.join(dir, `session-${n += 1}.json`);
    fs.writeFileSync(cfg, JSON.stringify({ sut: { answers_seq: answers(opts.args[opts.args.indexOf('-p') + 1]).map((reply) => answerOf({ reply })), cost: 0.1 } }));
    return require('../judged/backends.js').runChild({ command: process.execPath, prefixArgs: [FAKE_CLI, '--fake-config', cfg], ...opts });
  };
};
const LONG_R1 = `${R1} ${'IT reads every message you send here. '.repeat(8).trim()}`;

// Batch 16, task 25. Catches: a split the app makes and the runner drops; a speed table that still names lookupsToAnswer
// beside the six that make it up; and one that no longer prints a record from before the split.
test('task 25: the record keeps the six numbers of the session, and the speed table names them in place of lookupsToAnswer', async (t) => {
  const s = setup(t, [TWO()]);
  const o = io();
  await run.main(['--threads', s.file, '--out', s.out, '--label', 'split', '--execute'], o, { session: { runClaude: hookedSession(s.dir, (prompt) => (/disk is full/.test(prompt) ? [R2] : [LONG_R1, R1])) }, startSlack: async () => memorySlack({ stampTimes: true }), judge: s.judge });
  const [one, two] = [1, 2].map((k) => turnRecord(s.out, 'th-two', k));
  assert.deepEqual(Object.keys(one.timings.seconds.session), ['start', 'tools', 'deciding', 'writing', 'sendBacks', 'end'], o.errText());
  const whole = Object.values(one.timings.seconds.session).reduce((a, b) => a + b, 0);
  assert.ok(Math.abs(whole - one.timings.seconds.lookupsToAnswer) < 0.5, `${whole} of ${one.timings.seconds.lookupsToAnswer}`);
  const t2 = TWO();
  const speedOf = (session) => run.summarize([t2], new Map([one, two].map((r, i) => [`th-two#${i + 1}`, { ...r, timings: { ...r.timings, seconds: { messageToLookups: 0.1, lookupsToAnswer: 100, checks: 0.2, store: 0, total: 100.3, ...session } } }]))).speed[one.lane].top_phases;
  assert.deepEqual(speedOf({ session: { start: 5, tools: 40, deciding: 30, writing: 20, sendBacks: 4, end: 1 } }), [{ phase: 'tools', median_s: 40 }, { phase: 'deciding', median_s: 30 }, { phase: 'writing', median_s: 20 }]);
  for (const old of [{}, { session: null }]) assert.deepEqual(speedOf(old), [{ phase: 'lookupsToAnswer', median_s: 100 }, { phase: 'checks', median_s: 0.2 }, { phase: 'messageToLookups', median_s: 0.1 }]);
});

// The fresh review of 2026-12-19, finding 2. Catches: a turn with no split (cut, or half read) whose whole session is put
// beside the parts of the others, so "lookupsToAnswer" leads a lane whose other turns have none; and a table that does not
// say over how many turns its phases are.
test('task 25: in a lane where some turns have no split, the phases are those of the turns that have one, and the table says how many', async (t) => {
  const s = setup(t, [TWO()]);
  const o = io();
  await run.main(['--threads', s.file, '--out', s.out, '--label', 'mixed', '--execute'], o, { session: { runClaude: hookedSession(s.dir, (prompt) => (/disk is full/.test(prompt) ? [R2] : [LONG_R1, R1])) }, startSlack: async () => memorySlack({ stampTimes: true }), judge: s.judge });
  const [one, two] = [1, 2].map((k) => turnRecord(s.out, 'th-two', k));
  const timed = (r, seconds, send_back = r.send_back) => ({ ...r, send_back, timings: { ...r.timings, seconds: { messageToLookups: 0.1, checks: 0.2, store: 0, ...seconds } } });
  const split = { lookupsToAnswer: 100, total: 100.3, session: { start: 5, tools: 40, deciding: 30, writing: 20, sendBacks: 4, end: 1 } };
  const summary = run.summarize([TWO()], new Map([['th-two#1', timed(one, split)], ['th-two#2', timed(two, { lookupsToAnswer: 600, total: 600.3, session: null })]]));
  const lane = summary.speed[one.lane];
  assert.deepEqual(lane.top_phases.map((p) => p.phase), ['tools', 'deciding', 'writing']);
  assert.deepEqual([lane.turns, lane.phase_turns], [2, 1]);
  assert.match(run.renderReport({ ...summary, budget_usd: null, parts: [] }), /writing 20\.0 s \(over 1 of 2 turns\)/);
  // finding 5: a send-back whose seconds are not known is in no median
  const known = run.summarize([TWO()], new Map([['th-two#1', timed(one, split, { ...one.send_back, seconds: null })], ['th-two#2', timed(two, split, { ...one.send_back, seconds: 12 })]]));
  assert.equal(known.all.send_back_median_s, 12);
});

// Catches: the plan's own default printed for the sessions' limit, which is another.
test('the dry run prints the turn limit the sessions get', async (t) => {
  const s = setup(t, [TWO()]);
  const o = io();
  await run.main(['--threads', s.file, '--out', s.out, '--label', 'dry'], o, {});
  assert.match(o.text(), new RegExp(`--max-turns ${require('../../ask-aegis.js').MAX_TURNS}\\b`));
});

// Breaker round 7, BA7. Catches: the app's field for the calls made after the stored answer dropped by the runner, so its
// record shows none, or joined to tool_calls, where the runner's own check would let them back the answer's claim.
test('the audit record keeps the calls the session made after the stored answer, apart from those the answer is held to', async (t) => {
  const s = setup(t, [TWO()]);
  const o = io();
  const events = [{ type: 'assistant', message: { content: [{ type: 'tool_use', id: 't1', name: 'mcp__aegis-tools__net_dns', input: { name: 'printer.example.com' } }] } }, { type: 'user', message: { content: [{ type: 'tool_result', tool_use_id: 't1', is_error: false, content: 'ok' }] } }].map((e) => `${JSON.stringify(e)}\n`).join('');
  const hooked = hookedSession(s.dir, () => [LONG_R1, `${LONG_R1} I also checked the DNS records.`]);
  const session = async (opts) => { const r = await hooked(opts); const at = r.stdout.lastIndexOf('{"type":"result"'); return { ...r, stdout: `${r.stdout.slice(0, at)}${events}${r.stdout.slice(at)}` }; };
  await run.main(['--threads', s.file, '--out', s.out, '--label', 'later', '--execute'], o, { session: { runClaude: session }, startSlack: async () => memorySlack({ stampTimes: true }), judge: s.judge });
  const r = turnRecord(s.out, 'th-two', 1);
  assert.equal(r.reply, LONG_R1, o.errText());
  assert.deepEqual([r.audit.tool_calls, r.audit.later_calls.map((c) => c.tool)], [[], ['mcp__aegis-tools__net_dns']]);
});

test('each turn saves what the send-back did, and the summary and report count sends 0, 1 and 2 and the median added seconds', async (t) => {
  // catches: a record the app makes and the runner drops, sends counted over turns with no record (a session whose hook
  // never ran would read as a clean first answer), and a median taken over the turns that were never sent back
  const s = setup(t, [TWO()]);
  const o = io();
  const session = hookedSession(s.dir, (prompt) => (/disk is full/.test(prompt) ? [R2] : [LONG_R1, R1]));
  assert.equal(await run.main(['--threads', s.file, '--out', s.out, '--label', 'sends', '--execute'], o, { session: { runClaude: session }, startSlack: async () => memorySlack({ stampTimes: true }), judge: s.judge }), 0, o.errText());
  const [one, two] = [1, 2].map((k) => turnRecord(s.out, 'th-two', k));
  assert.equal(one.reply, R1, 'the shorter second answer is the one posted');
  assert.deepEqual({ ...one.send_back, seconds: 0 }, { sends: 1, sent: [['a']], left: [], seconds: 0 });
  assert.deepEqual(two.send_back, { sends: 0, sent: [], left: [], seconds: 0 });
  const sum = summaryOf(s.out);
  assert.deepEqual(sum.all.sends, { 0: { numerator: 1, denominator: 2, rate: 0.5 }, 1: { numerator: 1, denominator: 2, rate: 0.5 }, 2: { numerator: 0, denominator: 2, rate: 0 } });
  assert.equal(sum.all.send_back_median_s, one.send_back.seconds);
  const report = fs.readFileSync(path.join(s.out, 'report.md'), 'utf8');
  assert.match(report, /\| Turns sent back 0 times \| 1\/2 \(50\.0%\)/);
  assert.match(report, /\| Turns sent back once \| 1\/2 \(50\.0%\)/);
  assert.match(report, /\| Turns sent back twice \| 0\/2 \(0\.0%\)/);
  assert.match(report, /\| Median seconds a send-back added \(over turns sent back\) \| \d+\.\d s/);

  // a results file from before the field, and a turn whose hook never ran: read, and left out of the denominators
  const t2 = TWO();
  const of = (sendBack) => new Map([one, two].map((r, i) => { const { send_back: _, ...old } = r; return [`th-two#${i + 1}`, sendBack[i] === undefined ? old : { ...old, send_back: sendBack[i] }]; }));
  const none = run.summarize([t2], of([undefined, undefined])).all;
  assert.deepEqual([none.turns, none.sends[0], none.send_back_median_s], [2, { numerator: 0, denominator: 0, rate: null }, null]);
  const part = run.summarize([t2], of([{ sends: 2, sent: [['a'], ['a', 'd']], left: ['d'], seconds: 31.5 }, { sends: null, sent: [], left: ['a'], seconds: null }])).all;
  assert.deepEqual([part.sends[0], part.sends[2], part.send_back_median_s], [{ numerator: 0, denominator: 1, rate: 0 }, { numerator: 1, denominator: 1, rate: 1 }, 31.5]);
});
