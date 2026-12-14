// dnew.js <old root> <new root> <file> <log empty|found|nothing> [whole]: per line (or whole file), the d problems only the new root adds
const path = require('node:path'); const fs = require('node:fs');
const [o, n, file, logName, whole] = process.argv.slice(2);
const oc = require(path.join(path.resolve(o), 'apps/slack/src/contract.js')); const nc = require(path.join(path.resolve(n), 'apps/slack/src/contract.js'));
const entry = (kind, found) => ({ kind, query: 'Q', ok: true, found, summary: '' });
const log = { empty: [], found: ['directory','jamf','fleet'].map((k) => entry(k, true)), nothing: ['directory','jamf','fleet'].map((k) => entry(k, false)) }[logName];
const ctx = { asked: 'x', setup: '', log, guides: [], toolCalls: [], kinds: ['directory','jamf','fleet'] };
const text = fs.readFileSync(file, 'utf8');
for (const item of whole ? [text] : text.split('\n')) {
  const a = new Set(oc.replyChecks(item, ctx).d); const extra = nc.replyChecks(item, ctx).d.filter((p) => !a.has(p));
  for (const p of extra) console.log('+ ' + p.slice(0, 400));
}
