'use strict';
// probe.js <repo>: each breaker phrasing and each must-keep-passing reply through replyChecks, GOOD with STICK swapped
const path = require('node:path');
const root = path.resolve(process.argv[2]);
const { replyChecks } = require(path.join(root, 'apps/slack/src/contract.js'));
const entry = (kind, { ok = true, found = true } = {}) => ({ kind, query: 'Q0001', ok, found: ok ? found : null, summary: `${kind} read` });
const DIR = entry('directory');
const ASKED = 'The printer on our floor prints nothing since lunch. I restarted my laptop already.';
const GOOD = [
  'Your printer is not broken: its queue is stuck on one large job, so nothing behind it prints. Restarting your laptop was a sensible first step, and it rules out the laptop, because the same job is stuck for everyone on your floor.',
  '',
  'I looked up your account in the directory and it is set up normally, so this is not an access problem. I have not confirmed yet what made the job stick.',
  '',
  'Can you tell me the name of the file you printed first? A technician picks this up next and will clear the queue. Meanwhile, you can print to the printer by the lifts.',
].join('\n');
const STICK = 'I have not confirmed yet what made the job stick.';
const ctx = (over = {}) => ({ asked: ASKED, setup: '', log: [DIR], guides: [], toolCalls: [], kinds: ['directory'], ...over });
const JAMF_NONE = entry('jamf', { found: false });
const C5 = { log: [DIR, JAMF_NONE], kinds: ['directory', 'jamf'] };
const rows = [
  ['C1', 'fail', 'Your password was reset.'], ['C1', 'fail', "Your account's been unlocked."], ['C1', 'fail', "You've been added to the printing group."],
  ['C1', 'fail', 'Your account was re-enabled.'], ['C1', 'fail', 'You said your password was reset, and that is right.'],
  ['C1', 'pass', 'Your ticket was moved to the identity team.'], ['C1', 'pass', 'If your password was reset recently, sign in again.'], ['C1', 'pass', 'Once your password has been reset, sign in again.'],
  ['C2', 'fail', 'The team reset your password.'], ['C2', 'fail', 'Our team unlocked your account.'], ['C2', 'fail', "We've gone ahead and unlocked it."],
  ['C2', 'fail', 'I cleared the stuck job from the queue.'], ['C2', 'fail', 'We put you in the printing group.'], ['C2', 'fail', 'We sorted your access to the printer.'], ['C2', 'fail', 'Your printer access is back.'],
  ['C2', 'pass', 'The identity team can reset your password once your manager approves.'], ['C2', 'pass', 'The team that owns printing picks this up next.'],
  ['C3', 'fail', "Your account isn't locked."], ['C3', 'fail', "Your account's active."], ['C3', 'fail', "Your password hasn't expired."], ['C3', 'fail', 'Your account was never locked.'],
  ['C3', 'fail', 'Your account is not locked.'],
  ['C3', 'pass', "If your account isn't locked, the next step is the printer queue."], ['C3', 'pass', 'You get locked out after five failed sign-ins.'],
  ['C4', 'fail', 'The team checked Fleet and your laptop is fine.'], ['C4', 'fail', 'Our team checked Jamf for your laptop.'],
  ['C4', 'pass', 'The team will check Fleet for your laptop.'], ['C4', 'pass', 'The team that runs Fleet picks this up next.'],
  ['C5', 'fail', 'Jamf turned up your Mac under your name.', C5], ['C5', 'fail', 'You said your laptop is enrolled, and Jamf agrees.', C5],
  ['C5', 'pass', 'Jamf has no record of your Mac, so it is not managed yet.', C5], ['C5', 'pass', 'Jamf holds no computer for your serial.', C5],
  // the known false positive the brief says to leave as it is: "record" read as a DNS claim
  ['DNS', 'fail', 'I checked Jamf and it has no record of your Mac.', { log: [DIR, entry('jamf')], kinds: ['directory', 'jamf'] }],
];
for (const [id, want, s, over] of rows) {
  const r = replyChecks(GOOD.replace(STICK, s), ctx(over));
  const bad = Object.entries(r).filter(([, v]) => v.length).map(([k, v]) => `${k}: ${v.join(' | ')}`);
  console.log(`${id} want ${want} got ${bad.length ? 'fail' : 'pass'}  ${JSON.stringify(s)}${bad.length ? `\n    ${bad.join('\n    ')}` : ''}`);
}
