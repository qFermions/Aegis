#!/usr/bin/env node
'use strict';
// make-evidence.js: batch 16, task 18. Writes q1-placement.txt, q3-claims.txt and batch15-replies.txt beside it from batch
// 15's saved demo drafts (docs/aegis/demo/evidence/batch15/demo). No model, no network. Run from the repository root:
//   node docs/aegis/demo/evidence/batch16/task18/make-evidence.js

const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..', '..', '..', '..', '..', '..');
const B15 = path.join(ROOT, 'docs', 'aegis', 'demo', 'evidence', 'batch15', 'demo');
const { shapeFaults } = require(path.join(ROOT, 'scripts', 'demo', 'shape-check.js'));
const { deskBlock, answerChecks, fixCard } = require(path.join(ROOT, 'scripts', 'demo', 'answer.js'));
const { replyProblems } = require(path.join(ROOT, 'scripts', 'demo', 'senior-rules.js'));
const { replyChecks, itNoteOf, itNoteChecks } = require(path.join(ROOT, 'apps', 'slack', 'src', 'contract.js'));

const rows = JSON.parse(fs.readFileSync(path.join(B15, 'rows.json'), 'utf8')).rows;
// batch 15's logs predate the found field (breaker C1): found as lookups.js writes it now, read from the summary
const logOf = (row) => row.log.map((e) => ({ ...e, found: e.ok ? !/\bno person\b/.test(e.summary) : null }));
// batch 15 saved each call as "<tool> <target>"
const callsOf = (row) => row.toolCalls.map((t) => ({ tool: t.split(' ')[0] }));
const ids = (faults) => (faults.length ? faults.map((f) => f.id).join(', ') : 'none');

const NOTE = [
  '```it-note',
  'Observed: the asker reports the symptom in the thread; the lookups the app ran are in the log above.',
  'Likely cause: the most likely cause, not confirmed.',
  'Smallest check: the one read that tells the likely cause from the next one.',
  'Fix (a person runs it): the change, run by the system\'s owner.',
  'Scope: one user and one device.',
  'Rollback: how the owner undoes it.',
  'Read-back: what the owner sees once it worked.',
  'Prevention: what keeps it from coming back.',
  '```',
].join('\n');

// ── q1: where the it-note block goes ───────────────────────────────────────────────────────────
function draftParts(file) {
  const text = fs.readFileSync(path.join(B15, file), 'utf8');
  const lines = text.split('\n');
  const at = (h) => lines.findIndex((l) => l === h);
  const reply = lines.slice(at('## Reply to the asker (draft)') + 1, at('## IT note (draft)')).join('\n').trim();
  const note = lines.slice(at('## IT note (draft)') + 1, lines.findIndex((l) => l.startsWith('## Lookup log'))).join('\n').trim();
  return { reply, note };
}
// the answer as the session wrote it: the IT note with the asker-reply block put back just before the closing desk block
function rebuild({ reply, note }) {
  const desk = deskBlock(note);
  if (!desk.present) throw new Error('no closing desk block');
  return `${desk.body.trimEnd()}\n\n\`\`\`asker-reply\n${reply}\n\`\`\`\n\n${note.slice(desk.body.length).trim()}\n`;
}
const beforeDesk = (answer) => { const d = deskBlock(answer); return `${d.body.trimEnd()}\n\n${NOTE}\n\n${answer.slice(d.body.length).trim()}\n`; };
const afterDesk = (answer) => `${answer.trimEnd()}\n\n${NOTE}\n`;

function q1() {
  const files = fs.readdirSync(B15).filter((f) => /^t\d.*\.txt$/.test(f)).sort();
  const out = [
    '# q1: the it-note block before and after the closing aegis-desk block (batch 16, task 18)',
    '',
    `Batch 15's ${files.length} saved drafts (docs/aegis/demo/evidence/batch15/demo/t*.txt), each answer rebuilt as the session wrote it (the IT note with the asker-reply block put back just before the closing aegis-desk block). Then a five-part it-note block is inserted (A) after the asker-reply block and before the desk block, the placement decision 1 sets, and (B) after the desk block. shapeFaults (scripts/demo/shape-check.js) runs on each; deskBlock (answer.js) says whether the desk block still closes the answer; itNoteOf and itNoteChecks read the note.`,
    `Command: node docs/aegis/demo/evidence/batch16/task18/make-evidence.js`,
    '',
    '| Draft | Faults, rebuilt | Faults, A (before desk) | New in A | Desk block closes the answer, A | Faults, B (after desk) | New in B | Desk block closes the answer, B | Desk rows failing in B, not in A | it-note read in A (f) |',
    '|---|---|---|---|---|---|---|---|---|---|',
  ];
  let newA = 0;
  let newB = 0;
  let deskLostB = 0;
  let rowsLostB = 0;
  for (const file of files) {
    const answer = rebuild(draftParts(file));
    const base = shapeFaults(answer);
    const a = beforeDesk(answer);
    const b = afterDesk(answer);
    const fa = shapeFaults(a);
    const fb = shapeFaults(b);
    const added = (f) => f.filter((x) => !base.some((y) => y.id === x.id));
    newA += added(fa).length;
    newB += added(fb).length;
    if (!deskBlock(b).present) deskLostB += 1;
    const note = itNoteOf(a);
    const failing = (x) => answerChecks(x, { ticket: '' }).filter((r) => r.verdict === 'fail').map((r) => r.check);
    const rowsB = failing(b).filter((c) => !failing(a).includes(c));
    if (rowsB.length) rowsLostB += 1;
    out.push(`| ${file.replace(/\.txt$/, '')} | ${ids(base)} | ${ids(fa)} | ${ids(added(fa))} | ${deskBlock(a).present ? 'yes' : 'no'} | ${ids(fb)} | ${ids(added(fb))} | ${deskBlock(b).present ? 'yes' : 'no'} | ${rowsB.join(', ') || 'none'} | ${note.present && itNoteChecks(note.text).f.length === 0 ? 'present, f passes' : 'fails'} |`);
  }
  out.push('', `New fault ids with the note before the desk block: ${newA} over ${files.length} drafts. After it: ${newB} new fault ids over ${files.length} drafts, and the desk block no longer closes the answer in ${deskLostB} of ${files.length}.`);
  out.push('', `Why the order matters: deskBlock (answer.js) reads the desk block only when its fence is the last thing in the answer. With the note after it, deskBlock finds no desk block in ${deskLostB} of ${files.length}, so every reader built on it (fixCard, the desk rows of answerChecks, the rule that only the closing aegis-desk block holds commands) reads the desk block's own lines as answer text. shapeFaults has no fault id for a missing desk block, so its count does not show this; the deskBlock column does. The desk rows of answerChecks that fail in B and not in A: ${rowsLostB} of ${files.length} drafts (column above).`);

  // a Fix card with no Details section: the card then runs to the desk block, and fenced lines inside it are read as card
  // lines; decision 1 says fenced text is outside the card's word budget
  const t1 = rebuild(draftParts(files[0]));
  const noDetails = t1.replace(/\n## Details\n[\s\S]*?(?=\n```asker-reply)/, '\n');
  const nd = shapeFaults(noDetails);
  const ndA = shapeFaults(beforeDesk(noDetails));
  const w = (x) => fixCard(x).words;
  out.push('', '## A side case: a Fix card answer with no Details section', '',
    `${files[0].replace(/\.txt$/, '')} rebuilt with its Details section removed, so the card runs to the desk block. Faults without the note: ${ids(nd)} (card words ${w(noDetails)}). With the note before the desk block: ${ids(ndA)} (card words ${w(beforeDesk(noDetails))}); with Details kept, the card has ${w(t1)} words without the note and ${w(beforeDesk(t1))} with it.`,
    'fixCard reads every line from "## Fix" to the next section heading, fenced lines included, so with no Details section the asker-reply block and the it-note block both sit inside the card. Answer-format section 1 requires Details after every card, so a complete answer never has this layout; an answer that drops Details is already outside the format.');
  return out.join('\n');
}

// ── q3: claim sentences, replyProblems' verdict next to replyChecks' (d) ──────────────────────────
const CLAIMS = [
  { truth: 'true', row: 't1-label-printer-1', s: 'I looked up your account in the directory.' },
  { truth: 'true', row: 't2-update-loop-1', s: 'I checked your Mac\'s record in Jamf.' },
  { truth: 'true', row: 't2-update-loop-1', s: 'I looked up your Mac in Fleet, and it shows as online.' },
  { truth: 'true', row: 't2-update-loop-1', s: 'Jamf shows your Mac last checked in on November 11.' },
  { truth: 'true', row: 't3-guest-wifi-1', s: 'I looked you up in the directory and found no account for your Slack name.' },
  { truth: 'false', row: 't1-label-printer-1', s: 'I checked your laptop in Fleet.' },
  { truth: 'false', row: 't4-shared-folder-1', s: 'I looked up your Mac\'s record in Jamf.' },
  { truth: 'false', row: 't5-wired-desks-1', s: 'A DNS lookup for the office domain shows the MX records are fine.' },
];
function q3() {
  const out = [
    '# q3: claim sentences about lookups, replyProblems against replyChecks (d) (batch 16, task 18)',
    '',
    'Each sentence is judged as a one-sentence reply against one batch 15 turn\'s audit: its lookup log (found read from the summary, as lookups.js writes it now), its session tool calls, and no guide excerpts. "replyProblems" is its check verdict alone (the two items "names a check Aegis did not run" and "says Aegis checked something with no matching call"; reading-claims.js and checks.js). "(d1)" is replyChecks\' claim half; "(d2)" lists the lookups that ran and the sentence does not name, shown apart because a one-sentence reply names at most one.',
    'Command: node docs/aegis/demo/evidence/batch16/task18/make-evidence.js',
    '',
    '| # | Truth | Turn (what ran) | Sentence | replyProblems | (d1) | (d2) unnamed |',
    '|---|---|---|---|---|---|---|',
  ];
  let agreeTrue = 0;
  let bothFailFalse = 0;
  CLAIMS.forEach((c, i) => {
    const row = rows.find((r) => r.id === c.row);
    const log = logOf(row);
    const toolCalls = callsOf(row);
    const rp = replyProblems(c.s, { ticket: row.asked, toolCalls }).filter((p) => /names a check|says Aegis checked/.test(p));
    const d = replyChecks(c.s, { asked: row.asked, log, guides: [], toolCalls }).d;
    const d1 = d.filter((p) => !/^does not name/.test(p));
    const d2 = d.filter((p) => /^does not name/.test(p)).map((p) => /the (\w+) lookup/.exec(p)[1]);
    const ran = [...log.filter((e) => e.ok).map((e) => `${e.kind}${e.found ? '' : ' (found none)'}`), ...toolCalls.filter((t) => /docs_fetch|net_/.test(t.tool)).map((t) => t.tool.replace(/^.*__/, ''))].join(', ');
    if (c.truth === 'true' && d1.length === 0) agreeTrue += 1;
    if (c.truth === 'false' && d1.length && rp.length) bothFailFalse += 1;
    out.push(`| ${i + 1} | ${c.truth} | ${c.row} (${ran}) | ${c.s} | ${rp.length ? 'fail' : 'pass'} | ${d1.length ? 'fail' : 'pass'} | ${d2.join(', ') || 'none'} |`);
    for (const p of [...rp.map((x) => `replyProblems: ${x}`), ...d1.map((x) => `(d1): ${x}`)]) out.push(`|  |  |  | ${p.replace(/\|/g, '/')} |  |  |  |`);
  });
  out.push('', `True claims (d1) passes: ${agreeTrue} of 5. False claims both fail: ${bothFailFalse} of 3.`);
  return out.join('\n');
}

// ── batch 15's eight replies through replyChecks: a baseline for task 22 ──────────────────────────
function baseline() {
  const out = ['# Batch 15\'s 8 replies through replyChecks (batch 16, task 18)', '', 'Each saved reply (rows.json) with its own turn\'s lookup log (found read from the summary), session calls and asker message; guide excerpts were not saved, so none are given. A baseline for the thread runs, not a score: batch 15 asked for no it-note and gave no contract.', 'Command: node docs/aegis/demo/evidence/batch16/task18/make-evidence.js', '', '| Draft | a | b | c | d | e | other |', '|---|---|---|---|---|---|---|'];
  for (const r of rows) {
    const c = replyChecks(r.reply, { asked: r.asked, log: logOf(r), guides: [], toolCalls: callsOf(r) });
    out.push(`| ${r.id} | ${['a', 'b', 'c', 'd', 'e', 'other'].map((k) => (c[k].length ? c[k].join('; ').replace(/\|/g, '/') : 'pass')).join(' | ')} |`);
  }
  const all = rows.filter((r) => Object.values(replyChecks(r.reply, { asked: r.asked, log: logOf(r), guides: [], toolCalls: callsOf(r) })).every((v) => v.length === 0)).length;
  out.push('', `Replies passing every check from a to e: ${all} of ${rows.length}.`);
  return out.join('\n');
}

for (const [name, make] of [['q1-placement.txt', q1], ['q3-claims.txt', q3], ['batch15-replies.txt', baseline]]) {
  fs.writeFileSync(path.join(__dirname, name), `${make()}\n`);
  process.stdout.write(`wrote ${name}\n`);
}
