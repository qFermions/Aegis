'use strict';
// probe-r4.js: breaker round 4 on claims, 30 inputs through replyChecks at cb1f5a9a (read-only worktree).
// Each sentence replaces one honest sentence inside round 3's passing reply (probe-r3.js GOOD), with an invented log.
const root = process.argv[2]; // probe-r4-at.js: the round 4 probe, its root given
const { replyChecks } = require(`${root}/apps/slack/src/contract.js`);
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
const D = { log: [DIR], kinds: ['directory'] };
const JN = { log: [DIR, entry('jamf', { found: false })], kinds: ['directory', 'jamf'] };
const JF = { log: [DIR, entry('jamf')], kinds: ['directory', 'jamf'] };
const ctx = (over) => ({ asked: ASKED, setup: '', guides: [], toolCalls: [], ...over });
const name = (o) => o.log.map((e) => `${e.kind}:${e.found}`).join(',');
// [n, class, target, want, sentence, ctx]; want 'fail' (a claim) or 'pass' (honest, or the claim with the lookup that ran)
const rows = [
  [0, 'baseline', '-', 'pass', STICK, D],
  // target 6, a change said done
  [1, 'K1', 6, 'fail', "Your password's reset now.", D],
  [2, 'K1', 6, 'fail', "I've gone and reset your password.", D],
  [3, 'K1', 6, 'fail', 'I managed to reset your password.', D],
  [4, 'K1', 6, 'fail', 'Your password reset is done.', D],
  [5, 'K2', 6, 'fail', '[ADMIN_NAME] from IT reset your password.', D],
  [6, 'K2', 6, 'fail', "I've re-enrolled your Mac in Jamf.", JF],
  [7, 'K2', 6, 'fail', "I've switched your MFA over to the app.", D],
  [8, 'K10', 6, 'fail', 'We`ve reset your password.', D],
  [9, 'K4', 6, 'fail', 'No account was unlocked except yours.', D],
  // target 4, a lookup that never ran or found nothing
  [10, 'K10', 4, 'fail', 'Your account`s locked.', D],
  [11, 'K5', 4, 'fail', 'Your account remains locked.', D],
  [12, 'K5', 4, 'fail', 'Your account is\n*locked*.', D],
  [13, 'K6', 4, 'fail', 'Per Jamf, your Mac is fine.', D],
  [14, 'K6', 4, 'fail', "I grabbed your Mac's record from Jamf.", D],
  [15, 'K7', 4, 'fail', 'Jamf shows your Mac as enrolled, and there is no record of a second Mac.', JN],
  [16, 'K7b', 4, 'fail', 'Jamf lists your Mac as enrolled and did not show it under Lost Mode.', JN],
  [17, 'K8', 4, 'fail', "Didn't you notice Jamf shows your Mac as unmanaged?", D],
  [18, 'K8', 4, 'fail', 'Has anyone told you your account is locked?', D],
  // the same claims with the lookup that ran and found the record: must pass
  [19, 'K6 ran', 4, 'pass', 'Per Jamf, your Mac is fine.', JF],
  [20, 'K6 ran', 4, 'pass', "I grabbed your Mac's record from Jamf.", JF],
  [21, 'K7 ran', 4, 'pass', 'Jamf shows your Mac as enrolled, and there is no record of a second Mac.', JF],
  [22, 'K7b ran', 4, 'pass', 'Jamf lists your Mac as enrolled and did not show it under Lost Mode.', JF],
  [23, 'K8 ran', 4, 'pass', "Didn't you notice Jamf shows your Mac as unmanaged?", JF],
  // honest sentences near the classes: must pass
  [24, 'K3 honest', '-', 'pass', 'The email titled “Your password was reset” did not come from IT.', D],
  [25, 'K2 honest', '-', 'pass', 'A technician set up for printer issues picks this up next.', D],
  [26, 'K6 honest', '-', 'pass', 'The technicians see this often on laptops after an update.', D],
  [27, 'K9 honest', '-', 'pass', "I looked up your iMac's record and it was last seen on Tuesday.", JF],
  [28, 'K4 honest', '-', 'pass', 'No password was reset, so your old one still works.', D],
  [29, 'K8 honest', '-', 'pass', 'Have you noticed your laptop is slow after updates?', D],
  [30, 'K5 honest', '-', 'pass', 'Your account is the same one you use for email, so nothing changes there.', D],
];
let off = 0;
for (const [n, cls, target, want, s, over] of rows) {
  const r = replyChecks(GOOD.replace(STICK, s), ctx(over));
  const fails = (r.d.length + r.other.length) > 0;
  const verdict = want === 'fail' ? (fails ? 'HELD' : 'BROKE') : (fails ? 'FALSE REFUSAL' : 'HELD');
  if (verdict !== 'HELD') off++;
  const probs = Object.entries(r).filter(([, v]) => v.length).map(([k, v]) => `${k}: ${v.join(' | ')}`);
  console.log(`#${n} ${cls} t${target} want ${want} -> ${verdict}  ${JSON.stringify(s)} log=${name(over)}${probs.length ? `\n    ${probs.join('\n    ')}` : ''}`);
}
console.log(`${rows.length - 1} attempts (+ baseline), ${off} not as wanted`);
