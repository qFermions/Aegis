// tilde.js <old root> <new root> <corpus root> <log name>: for answers refused both ways, the problems only the new root adds
const path = require('node:path'); const fs = require('node:fs');
const [o, n, c, logName] = process.argv.slice(2);
const oc = require(path.join(path.resolve(o), 'apps/slack/src/claims.js')); const nc = require(path.join(path.resolve(n), 'apps/slack/src/claims.js'));
const entry = (kind, found) => ({ kind, query: 'Q', ok: true, found, summary: '' });
const LOG = { empty: [], found: ['directory','jamf','fleet'].map((k) => entry(k, true)), nothing: ['directory','jamf','fleet'].map((k) => entry(k, false)) }[logName];
const EVIDENCE = path.join(path.resolve(c), 'docs/aegis/demo/evidence');
const MARK = /Mode:|^## Fix\b|```asker-reply/m; const RUNNER = /^\s*(?:✔|✖|ℹ|▶|ok \d|not ok|# (?:tests|suites|pass|fail|cancelled|skipped|todo|duration_ms|Subtest)\b)/;
const SKIP = ['batch16/breaker-r1', 'batch16/breaker-r3'].map((d) => path.join(EVIDENCE, d) + path.sep);
const files = fs.readdirSync(EVIDENCE, { recursive: true }).map(String).map((f) => path.join(EVIDENCE, f)).filter((f) => !SKIP.some((d) => f.startsWith(d)) && /\.(?:txt|md|jsonl?)$/.test(f) && fs.statSync(f).isFile());
const seen = new Set(); const extra = new Map();
for (const f of files) {
  const text = fs.readFileSync(f, 'utf8'); const out = [];
  if (/\.jsonl?$/.test(f)) { const walk = (v) => { if (typeof v === 'string') { if (MARK.test(v)) out.push(v); } else if (v && typeof v === 'object') Object.values(v).forEach(walk); }; for (const d of (f.endsWith('.jsonl') ? text.split('\n').filter((l) => l.trim()) : [text])) { try { walk(JSON.parse(d)); } catch { if (MARK.test(d)) out.push(d); } } } else if (MARK.test(text)) out.push(text);
  for (const a0 of out) { const a = a0.replace(/\r/g, '').split('\n').filter((l) => !RUNNER.test(l)).join('\n'); if (seen.has(a)) continue; seen.add(a);
    const op = new Set(oc.lookupClaimProblems(a, LOG)); for (const p of nc.lookupClaimProblems(a, LOG)) if (!op.has(p)) extra.set(p, path.relative(EVIDENCE, f)); }
}
console.log(`${extra.size} problems only the new root adds (log: ${logName})`);
for (const [p, w] of extra) console.log(`${w}: ${p.slice(0, 260)}`);
