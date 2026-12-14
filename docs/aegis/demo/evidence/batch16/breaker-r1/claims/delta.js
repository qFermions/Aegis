#!/usr/bin/env node
'use strict';
// delta.js <old root> <new root>: batch 16 breaker round 1. What a change to scripts/demo/answer.js or
// apps/slack/src/claims.js does to the recorded model answers, judged by the module copy under each root (the old root is
// an export of the base commit, `git archive <base> scripts apps config | tar -x -C <dir>`; the new root is the worktree).
// No model, no network, writes nothing. Run from the repository root:
//   node docs/aegis/demo/evidence/batch16/breaker-r1/claims/delta.js <old root> <new root>
// Corpus: every .txt, .md, .json and .jsonl under docs/aegis/demo/evidence (this round's folder left out). A JSON file is
// parsed and each string in it holding a Mode: line, a "## Fix" card or an asker-reply block is an answer; any other file
// holding one is an answer whole. Test runner lines (a line opening with a check mark, a cross, "ok", "not ok" or a "# tests" count) are
// left out.
//   answer.js: userMessageProblems on the two places it runs, each answer's "Tell the user now" slot (every "## Fix" card,
//     through fixCard) and each asker-reply block (as replyProblems gets it); then on every distinct answer line, which is
//     wider than where the check runs, to show what a widening could reach.
//   claims.js: lookupClaimProblems on every distinct answer line with an empty log, and on each batch 15 demo draft (reply
//     and IT note) against its own lookup log.
//   contract.js: replyChecks with an empty log on every asker reply (every letter) and on every distinct answer line (d
//     only); then on each batch 15 demo reply with its own turn's log, calls and asker message (as
//     batch16/task18/make-evidence.js reads them).
// '+' newly refused (old passes, new fails), '-' newly passed, '~' refused both ways with other reasons.

const fs = require('node:fs');
const path = require('node:path');

const [oldRoot, newRoot] = process.argv.slice(2).map((p) => path.resolve(p));
if (!oldRoot || !newRoot) { console.error('usage: delta.js <old root> <new root>'); process.exit(2); }
const ROOT = path.resolve(__dirname, '..', '..', '..', '..', '..', '..', '..');
const EVIDENCE = path.join(ROOT, 'docs', 'aegis', 'demo', 'evidence');
const SELF = path.resolve(__dirname, '..');
const load = (root, rel) => require(path.join(root, rel));
const mods = (root) => ({
  answer: load(root, 'scripts/demo/answer.js'),
  senior: load(root, 'scripts/demo/senior-rules.js'),
  claims: load(root, 'apps/slack/src/claims.js'),
  contract: load(root, 'apps/slack/src/contract.js'),
});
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
const files = fs.readdirSync(EVIDENCE, { recursive: true }).map(String)
  .map((f) => path.join(EVIDENCE, f))
  .filter((f) => !f.startsWith(SELF + path.sep) && /\.(?:txt|md|jsonl?)$/.test(f) && fs.statSync(f).isFile());
const answers = [];
for (const f of files) for (const a of answersIn(f)) answers.push({ file: path.relative(EVIDENCE, f), text: a.replace(/\r/g, '') });
const clean = (t) => t.split('\n').filter((l) => !RUNNER.test(l)).join('\n');

// the places userMessageProblems runs: every card's "Tell the user now" slot, every asker-reply block
function slotsOf(text, m) {
  const out = [];
  const t = clean(text);
  const cards = [...t.matchAll(/^## Fix\b/gm)].map((x) => x.index);
  for (const at of cards) { const c = m.answer.fixCard(t.slice(at)); if (c.present && c.parts.tellNow) out.push(['tell-now', c.parts.tellNow]); }
  for (const x of t.matchAll(/^[ \t]*```[ \t]*asker-reply[ \t]*\n([\s\S]*?)\n[ \t]*```[ \t]*$/gm)) out.push(['asker-reply', x[1].trim()]);
  return out;
}

const show = (s) => JSON.stringify(s.length > 160 ? `${s.slice(0, 157)}...` : s);
function compare(title, items, judge) {
  // items: [{ where, text }] distinct by text; judge(m, text) -> [reason]
  const plus = []; const minus = []; const other = [];
  for (const it of items) {
    const o = judge(OLD, it.text); const n = judge(NEW, it.text);
    if (!o.length && n.length) plus.push({ ...it, n });
    else if (o.length && !n.length) minus.push({ ...it, o });
    else if (o.length && JSON.stringify(o) !== JSON.stringify(n)) other.push({ ...it, o, n });
  }
  const out = [`=== ${title}: ${items.length} distinct; newly refused (+) ${plus.length}, newly passed (-) ${minus.length}, refused both ways for other reasons (~) ${other.length}`];
  for (const p of plus) out.push(`+ ${p.where}: ${show(p.text)}`, `    new: ${p.n.join(' | ')}`);
  for (const p of minus) out.push(`- ${p.where}: ${show(p.text)}`, `    old: ${p.o.join(' | ')}`);
  for (const p of other) out.push(`~ ${p.where}: ${show(p.text)}`, `    old: ${p.o.join(' | ')}`, `    new: ${p.n.join(' | ')}`);
  return out.join('\n');
}
const distinct = (pairs) => { const seen = new Map(); for (const [where, text] of pairs) if (text && !seen.has(text)) seen.set(text, { where, text }); return [...seen.values()]; };

const out = [`corpus: ${files.length} files under docs/aegis/demo/evidence (this round's folder left out), ${answers.length} answers in ${new Set(answers.map((a) => a.file)).size} files`];

// answer.js; batch 15's demo replies were saved outside an asker-reply fence (rows.json), so they are added as such
const B15 = path.join(EVIDENCE, 'batch15', 'demo');
const rows = JSON.parse(fs.readFileSync(path.join(B15, 'rows.json'), 'utf8')).rows;
const slots = distinct([...answers.flatMap((a) => slotsOf(a.text, NEW).map(([kind, s]) => [`${a.file} (${kind})`, s])), ...rows.map((r) => [`batch15/demo/${r.id} (asker-reply)`, r.reply])]);
out.push(compare('answer.js userMessageProblems, the slots it runs on (tell-now, asker-reply)', slots, (m, t) => m.answer.userMessageProblems(t)));
const lines = distinct(answers.flatMap((a) => clean(a.text).split('\n').map((l) => [a.file, l.trim()])));
out.push(compare('answer.js userMessageProblems, every distinct answer line (wider than where it runs)', lines, (m, t) => m.answer.userMessageProblems(t)));

// claims.js
out.push(compare('claims.js lookupClaimProblems, every distinct answer line, empty log', lines, (m, t) => m.claims.lookupClaimProblems(t, [])));
// contract.js (d), with no lookup log, no calls and no setup: every asker reply (every letter), then every distinct line (d only)
const flat = (r, keys) => keys.flatMap((k) => r[k].map((p) => `${k}: ${p}`));
const replies = slots.filter((s) => / \(asker-reply\)$/.test(s.where));
out.push(compare('contract.js replyChecks, every asker reply, empty log (all letters)', replies, (m, t) => flat(m.contract.replyChecks(t, {}), ['a', 'b', 'c', 'd', 'e', 'other'])));
out.push(compare('contract.js replyChecks, every distinct answer line, empty log (d only)', lines, (m, t) => flat(m.contract.replyChecks(t, {}), ['d'])));
// as task18/make-evidence.js: batch 15's logs predate the found field, read from the summary; calls saved as "<tool> <target>"
const logOf = (row) => row.log.map((e) => ({ ...e, found: e.ok ? !/\bno person\b/.test(e.summary) : null }));
const callsOf = (row) => row.toolCalls.map((t) => ({ tool: t.split(' ')[0] }));
function draftParts(id) {
  const text = fs.readFileSync(path.join(B15, `${id}.txt`), 'utf8');
  const l = text.split('\n');
  const at = (h) => l.findIndex((x) => x === h);
  return { reply: l.slice(at('## Reply to the asker (draft)') + 1, at('## IT note (draft)')).join('\n').trim(), note: l.slice(at('## IT note (draft)') + 1, l.findIndex((x) => x.startsWith('## Lookup log'))).join('\n').trim() };
}
out.push('=== batch 15 demo drafts (reply and IT note), lookupClaimProblems against each draft\'s own log; then replyChecks on each reply: old -> new');
for (const row of rows) {
  const { reply, note } = draftParts(row.id);
  const log = logOf(row);
  const o = OLD.claims.lookupClaimProblems(`${reply}\n${note}`, log); const n = NEW.claims.lookupClaimProblems(`${reply}\n${note}`, log);
  const ctx = { asked: row.asked, setup: '', log, guides: [], toolCalls: callsOf(row) };
  const flat = (r) => Object.entries(r).flatMap(([k, v]) => v.map((p) => `${k}: ${p}`));
  const ro = flat(OLD.contract.replyChecks(reply, ctx)); const rn = flat(NEW.contract.replyChecks(reply, ctx));
  out.push(`${row.id} log=${log.map((e) => `${e.kind}:${e.found}`).join(',')} claims old=${o.length} new=${n.length}; replyChecks old=${ro.length} new=${rn.length}`);
  for (const p of n.filter((x) => !o.includes(x))) out.push(`  + claims: ${p}`);
  for (const p of o.filter((x) => !n.includes(x))) out.push(`  - claims: ${p}`);
  for (const p of rn.filter((x) => !ro.includes(x))) out.push(`  + replyChecks: ${p}`);
  for (const p of ro.filter((x) => !rn.includes(x))) out.push(`  - replyChecks: ${p}`);
}
console.log(out.join('\n'));
