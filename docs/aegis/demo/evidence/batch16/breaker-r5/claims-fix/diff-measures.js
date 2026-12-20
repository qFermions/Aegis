// diff-measures.js <old> <new> <file>: replyChecks d on one whole evidence answer, log every read found nothing; prints the problems only one side has
const path = require('path'); const fs = require('fs');
const [o, n, f] = process.argv.slice(2);
const RUNNER = /^\s*(?:✔|✖|ℹ|▶|ok \d|not ok|# (?:tests|suites|pass|fail|cancelled|skipped|todo|duration_ms|Subtest)\b)/;
const text = fs.readFileSync(f, 'utf8').replace(/\r/g, '').split('\n').filter((l) => !RUNNER.test(l)).join('\n');
const KINDS = ['directory', 'jamf', 'fleet'];
const ctx = { asked: '', setup: '', log: KINDS.map((k) => ({ kind: k, query: 'Q0001', ok: true, found: false, summary: `${k} read` })), guides: [], toolCalls: [], kinds: KINDS };
const a = require(path.join(o, 'apps/slack/src/contract.js')).replyChecks(text, ctx).d, b = require(path.join(n, 'apps/slack/src/contract.js')).replyChecks(text, ctx).d;
console.log(`old ${a.length} problems, new ${b.length}`);
const sa = new Set(a), sb = new Set(b);
for (const x of b) if (!sa.has(x)) console.log('new only:', x);
for (const x of a) if (!sb.has(x)) console.log('old only:', x);
const count = (xs) => xs.reduce((m, x) => m.set(x, (m.get(x) || 0) + 1), new Map());
const ca = count(a), cb = count(b);
for (const [x, k] of cb) if (k !== (ca.get(x) || 0)) console.log(`count ${ca.get(x) || 0} -> ${k}:`, x);
