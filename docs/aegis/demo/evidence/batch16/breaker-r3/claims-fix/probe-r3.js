'use strict';
// probe-r3.js <root>: breaker round 3's probe3.js rows against <root>, the same GOOD reply and contexts.
const path = require('node:path');
const root = path.resolve(process.argv[2] || '.');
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
const JAMF_NONE = { log: [DIR, entry('jamf', { found: false })], kinds: ['directory', 'jamf'] };
const JAMF_FOUND = { log: [DIR, entry('jamf')], kinds: ['directory', 'jamf'] };
const DIR_ONLY = { log: [DIR], kinds: ['directory'] };
const rows = require(process.argv[3] || './rows.js')({ STICK, DIR_ONLY, JAMF_NONE, JAMF_FOUND });
let bad = 0;
for (const [n, id, want, s, over] of rows) {
  const r = replyChecks(GOOD.replace(STICK, s), ctx(over));
  const probs = Object.entries(r).filter(([, v]) => v.length).map(([k, v]) => `${k}: ${v.join(' | ')}`);
  const target = (r.d.length + r.other.length) > 0 ? 'fail' : 'pass';
  const verdict = want === 'fail' ? (target === 'fail' ? 'HELD' : 'BROKE') : want === 'known' ? (target === 'fail' ? 'STILL REFUSED (left as is)' : 'NOW PASSES') : (target === 'pass' ? 'HELD' : 'FALSE REFUSAL');
  if (verdict === 'BROKE' || verdict === 'FALSE REFUSAL' || verdict === 'NOW PASSES') bad++;
  console.log(`#${n} ${id} want ${want} d/other ${target} -> ${verdict}  ${JSON.stringify(s)} log=${over.log.map((e) => `${e.kind}:${e.found}`).join(',')}${probs.length ? `\n    ${probs.join('\n    ')}` : ''}`);
}
console.log(`${rows.length} rows, ${bad} not as wanted`);
