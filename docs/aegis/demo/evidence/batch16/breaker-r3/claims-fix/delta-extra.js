#!/usr/bin/env node
'use strict';
// delta-extra.js <old root> <new root> <corpus root>: batch 16 breaker round 3, claims fix. What round 1's delta.js does
// not reach: claims.js on whole answers (session.js runs it on a whole model answer, so a line join or a pronoun read
// shows only there), and contract.js d with logs whose reads found nothing (the not-found exemption) or found everything.
// Corpus: as round 1's delta.js, every .txt, .md, .json and .jsonl under <corpus root>/docs/aegis/demo/evidence holding a
// Mode: line, a "## Fix" card or an asker-reply block, with batch16/breaker-r1 and batch16/breaker-r3 left out. No model,
// no network, writes nothing. '+' newly refused (old passes, new fails), '-' newly passed, '~' refused both ways with
// other reasons.
const fs = require('node:fs');
const path = require('node:path');

const [oldRoot, newRoot, corpusRoot] = process.argv.slice(2).map((p) => path.resolve(p));
if (!oldRoot || !newRoot || !corpusRoot) { console.error('usage: delta-extra.js <old root> <new root> <corpus root>'); process.exit(2); }
const EVIDENCE = path.join(corpusRoot, 'docs', 'aegis', 'demo', 'evidence');
const SKIP = ['batch16/breaker-r1', 'batch16/breaker-r3'].map((d) => path.join(EVIDENCE, d) + path.sep);
const mods = (root) => ({ claims: require(path.join(root, 'apps/slack/src/claims.js')), contract: require(path.join(root, 'apps/slack/src/contract.js')) });
const OLD = mods(oldRoot);
const NEW = mods(newRoot);

const MARK = /Mode:|^## Fix\b|```asker-reply/m;
const RUNNER = /^\s*(?:✔|✖|ℹ|▶|ok \d|not ok|# (?:tests|suites|pass|fail|cancelled|skipped|todo|duration_ms|Subtest)\b)/;
function answersIn(file) {
  const text = fs.readFileSync(file, 'utf8');
  if (/\.jsonl?$/.test(file)) {
    const out = [];
    const walk = (v) => { if (typeof v === 'string') { if (MARK.test(v)) out.push(v); } else if (v && typeof v === 'object') Object.values(v).forEach(walk); };
    const docs = file.endsWith('.jsonl') ? text.split('\n').filter((l) => l.trim()) : [text];
    for (const d of docs) { try { walk(JSON.parse(d)); } catch { if (MARK.test(d)) out.push(d); } }
    return out;
  }
  return MARK.test(text) ? [text] : [];
}
const files = fs.readdirSync(EVIDENCE, { recursive: true }).map(String).map((f) => path.join(EVIDENCE, f))
  .filter((f) => !SKIP.some((d) => f.startsWith(d)) && /\.(?:txt|md|jsonl?)$/.test(f) && fs.statSync(f).isFile());
const answers = [];
const seen = new Set();
for (const f of files) {
  for (const a of answersIn(f)) {
    const text = a.replace(/\r/g, '').split('\n').filter((l) => !RUNNER.test(l)).join('\n');
    if (!seen.has(text)) { seen.add(text); answers.push({ where: path.relative(EVIDENCE, f), text }); }
  }
}
const lineSet = new Map();
for (const a of answers) for (const l of a.text.split('\n')) { const t = l.trim(); if (t && !lineSet.has(t)) lineSet.set(t, { where: a.where, text: t }); }
const lines = [...lineSet.values()];
const replies = [];
for (const a of answers) for (const x of a.text.matchAll(/^[ \t]*```[ \t]*asker-reply[ \t]*\n([\s\S]*?)\n[ \t]*```[ \t]*$/gm)) replies.push({ where: a.where, text: x[1].trim() });

const show = (s) => JSON.stringify(s.length > 200 ? `${s.slice(0, 197)}...` : s);
function compare(title, items, judge) {
  const plus = []; const minus = []; const other = [];
  for (const it of items) {
    const o = judge(OLD, it.text); const n = judge(NEW, it.text);
    if (!o.length && n.length) plus.push({ ...it, n });
    else if (o.length && !n.length) minus.push({ ...it, o });
    else if (o.length && JSON.stringify(o) !== JSON.stringify(n)) other.push({ ...it, o, n });
  }
  console.log(`=== ${title}: ${items.length} items; newly refused (+) ${plus.length}, newly passed (-) ${minus.length}, refused both ways with other reasons (~) ${other.length}`);
  for (const p of plus) console.log(`+ ${p.where}: ${show(p.text)}\n    new: ${p.n.join(' | ').slice(0, 300)}`);
  for (const p of minus) console.log(`- ${p.where}: ${show(p.text)}\n    old: ${p.o.join(' | ').slice(0, 300)}`);
  for (const p of other) console.log(`~ ${p.where}: ${show(p.text)}\n    old: ${p.o.join(' | ').slice(0, 300)}\n    new: ${p.n.join(' | ').slice(0, 300)}`);
}

const entry = (kind, found) => ({ kind, query: 'Q0001', ok: true, found, summary: `${kind} read` });
const KINDS = ['directory', 'jamf', 'fleet'];
const LOGS = {
  empty: [],
  'every read found': KINDS.map((k) => entry(k, true)),
  'every read found nothing': KINDS.map((k) => entry(k, false)),
};
console.log(`corpus: ${files.length} files, ${answers.length} distinct answers, ${lines.length} distinct lines, ${replies.length} asker replies`);
for (const [name, log] of Object.entries(LOGS)) {
  compare(`claims.js lookupClaimProblems, whole answers, log: ${name}`, answers, (m, t) => m.claims.lookupClaimProblems(t, log));
}
const ctx = (log) => ({ asked: '', setup: '', log, guides: [], toolCalls: [], kinds: KINDS });
for (const name of ['every read found', 'every read found nothing']) {
  compare(`contract.js replyChecks d, every distinct line, log: ${name}`, lines, (m, t) => m.contract.replyChecks(t, ctx(LOGS[name])).d);
  compare(`contract.js replyChecks d, whole answers, log: ${name}`, answers, (m, t) => m.contract.replyChecks(t, ctx(LOGS[name])).d);
}
compare('contract.js replyChecks d, whole answers, log: empty', answers, (m, t) => m.contract.replyChecks(t, ctx([])).d);
compare('contract.js replyChecks (all letters), asker replies, log: every read found nothing', replies, (m, t) => Object.values(m.contract.replyChecks(t, ctx(LOGS['every read found nothing']))).flat());
