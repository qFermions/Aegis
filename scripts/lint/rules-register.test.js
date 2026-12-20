#!/usr/bin/env node
'use strict';
// rules-register.test.js (batch 14, task 7): docs/aegis/rules-register.md stays tied to the
// two files it explains. Each check runs on the real register (must pass) and on one mutated
// copy that holds the wrong register it exists to catch (must fail).
// Run: node --test scripts/lint/rules-register.test.js

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const ROOT = path.resolve(__dirname, '..', '..');
const REGISTER = 'docs/aegis/rules-register.md';
const SOURCES = { CL: 'CLAUDE.md', AF: 'docs/aegis/answer-format.md' };
// Batch 16, task 21: the Slack front door's rules (SL-<n>) cite its contract and the code that holds it.
const SL_FILES = ['docs/aegis/slack/reply-contract.md', 'apps/slack/src/contract.js'];
// The cases an example must not match: the judged dev set, the four lane dev sets, the
// ticket corpora and the desk's own tickets.
const CASE_FILES = [
  'scripts/eval/judged/dev-cases.jsonl',
  ...['infrastructure', 'networking', 'security', 'software-engineering'].map((l) => `docs/aegis/batch12/lanes/${l}-dev-cases.jsonl`),
  ...['ms', 'gws', 'g2', 'g3'].map((c) => `scripts/eval/${c}-tickets.json`),
  'scripts/demo/customers/tickets.json',
  'scripts/demo/customers/tickets-messy.json',
  'scripts/eval/thread/dev-threads.jsonl', // batch 16, task 21: the Slack thread cases
];
const WINDOW = 6; // words an example may share with a case before it counts as that case

const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');
const lines = (text) => text.replace(/\r\n?/g, '\n').split('\n');
const words = (text) => text.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim().split(' ').filter(Boolean);

// One table row per rule: | id | instruction (file:line, "phrase") | who | why | where | review | example |
// An SL row may hold more than one reference; refs is every one, and file, line and phrase are the first.
const REF = /\((CLAUDE\.md|docs\/aegis\/answer-format\.md|docs\/aegis\/slack\/reply-contract\.md|apps\/slack\/src\/contract\.js):(\d+), "([^"]+)"\)/g;
function parseRows(text) {
  return lines(text).filter((l) => /^\|\s*(CL|AF|SL)-/.test(l)).map((raw) => {
    const cells = raw.replace(/^\|/, '').replace(/\|\s*$/, '').split('|').map((c) => c.trim());
    const refs = [...(cells[1] || '').matchAll(REF)].map((m) => ({ file: m[1], line: Number(m[2]), phrase: m[3] }));
    const ref = refs[0];
    return { raw, cells, id: cells[0], refs, file: ref && ref.file, line: ref && ref.line, phrase: ref && ref.phrase, example: cells[6] || '' };
  });
}

function sectionOf(afLines, lineNo) { // the answer-format section a line sits in; 0 before section 1
  let section = 0;
  for (let i = 0; i < lineNo && i < afLines.length; i++) { const m = /^## (\d+)\. /.exec(afLines[i]); if (m) section = Number(m[1]); }
  return section;
}

const checks = {
  shape(rows) {
    const bad = rows.filter((r) => r.cells.length !== 7 || r.cells.some((c) => !c) || !r.file);
    return bad.map((r) => `${r.id || r.raw.slice(0, 40)}: needs 7 filled cells and a (file:line, "phrase") reference`);
  },
  uniqueIds(rows) {
    const seen = new Set(); const out = [];
    for (const r of rows) { if (seen.has(r.id)) out.push(`${r.id} appears twice`); seen.add(r.id); }
    return out;
  },
  idsMatchFiles(rows, src) {
    const af = lines(src[SOURCES.AF]); const out = [];
    for (const r of rows) {
      const m = /^(CL|AF|SL)-(\d+)(?:\.(\d+))?$/.exec(r.id);
      if (!m) { out.push(`${r.id}: id is not CL-<n>, AF-<section>.<n> or SL-<n>`); continue; }
      if (m[1] === 'SL') {
        for (const f of r.refs.map((x) => x.file)) if (!SL_FILES.includes(f)) out.push(`${r.id}: cites ${f}, expected one of ${SL_FILES.join(', ')}`);
        if (m[3] !== undefined) out.push(`${r.id}: an SL id has no section`);
        continue;
      }
      if (r.file !== SOURCES[m[1]]) out.push(`${r.id}: cites ${r.file}, expected ${SOURCES[m[1]]}`);
      if (m[1] === 'CL' && m[3] !== undefined) out.push(`${r.id}: a CLAUDE.md id has no section`);
      if (m[1] === 'AF' && (m[3] === undefined || sectionOf(af, r.line) !== Number(m[2]))) out.push(`${r.id}: line ${r.line} sits in section ${sectionOf(af, r.line)}`);
    }
    return out;
  },
  linesHoldPhrases(rows, src) {
    const out = [];
    for (const r of rows) {
      for (const ref of r.refs.length ? r.refs : [r]) {
        const line = ref.file && lines(src[ref.file])[ref.line - 1];
        if (line === undefined) out.push(`${r.id}: ${ref.file}:${ref.line} does not exist`);
        else if (!line.includes(ref.phrase)) out.push(`${r.id}: ${ref.file}:${ref.line} does not hold "${ref.phrase}"`);
      }
    }
    return out;
  },
  coreRulesCovered(rows, src) {
    const cl = lines(src[SOURCES.CL]);
    const start = cl.indexOf('## Core Behavior Rules');
    const out = [];
    for (let n = 1; n <= 12; n++) {
      const at = cl.findIndex((l, i) => i > start && l.startsWith(`${n}. **`));
      if (start < 0 || at < 0) { out.push(`Core Behavior Rule ${n} not found in CLAUDE.md`); continue; }
      if (!rows.some((r) => r.file === SOURCES.CL && r.line === at + 1)) out.push(`Core Behavior Rule ${n} (CLAUDE.md:${at + 1}) has no row`);
    }
    return out;
  },
  sectionsCovered(rows, src) {
    const af = lines(src[SOURCES.AF]); const out = [];
    af.forEach((l, i) => {
      const m = /^## (\d+)\. /.exec(l);
      if (m && !rows.some((r) => r.file === SOURCES.AF && r.id.startsWith(`AF-${m[1]}.`) && sectionOf(af, r.line) === Number(m[1]))) out.push(`answer-format section ${m[1]} (line ${i + 1}) has no row`);
    });
    return out;
  },
  noLongDash(text) {
    return lines(text).map((l, i) => (/[–—]/.test(l) ? `register line ${i + 1} holds a long dash` : null)).filter(Boolean);
  },
  examplesMatchNoCase(rows, cases) {
    const out = [];
    for (const r of rows) {
      const w = words(r.example);
      for (let i = 0; i + WINDOW <= w.length; i++) {
        const gram = ` ${w.slice(i, i + WINDOW).join(' ')} `;
        const hit = cases.find((c) => c.text.includes(gram));
        if (hit) { out.push(`${r.id}: example shares "${gram.trim()}" with ${hit.file}`); break; }
      }
    }
    return out;
  },
};

function load() {
  const text = read(REGISTER);
  const src = { [SOURCES.CL]: read(SOURCES.CL), [SOURCES.AF]: read(SOURCES.AF), ...Object.fromEntries(SL_FILES.map((f) => [f, read(f)])) };
  const cases = CASE_FILES.map((file) => ({ file, text: ` ${words(read(file)).join(' ')} ` }));
  return { text, rows: parseRows(text), src, cases };
}

// Swap one row's line for another in the register text, so a mutation goes through the parser.
const mutateRow = (text, row, next) => text.replace(row.raw, next);

test('task 7: the register has rows from both files, each with 7 filled cells and a reference', () => {
  const { rows } = load();
  assert.ok(rows.some((r) => r.id.startsWith('CL-')) && rows.some((r) => r.id.startsWith('AF-')), 'rows from both files');
  assert.deepEqual(checks.shape(rows), []);
  // wrong register: a row whose "why" cell was left empty instead of saying "not recorded"
  const r = rows[0]; const cells = [...r.cells]; cells[3] = '';
  assert.notDeepEqual(checks.shape(parseRows(mutateRow(load().text, r, `| ${cells.join(' | ')} |`))), []);
});

test('task 7: every id is unique', () => {
  const { text, rows } = load();
  assert.deepEqual(checks.uniqueIds(rows), []);
  // wrong register: a rule split in two that kept its parent's id
  assert.notDeepEqual(checks.uniqueIds(parseRows(`${text}\n${rows[1].raw}\n`)), []);
});

test('task 7: CL ids cite CLAUDE.md, AF ids cite answer-format.md in the section their id names', () => {
  const { text, rows, src } = load();
  assert.deepEqual(checks.idsMatchFiles(rows, src), []);
  // wrong register: an AF row numbered for one section that points into another
  const r = rows.find((x) => x.id.startsWith('AF-9.'));
  const moved = r.raw.replace(r.id, 'AF-10.99');
  assert.notDeepEqual(checks.idsMatchFiles(parseRows(mutateRow(text, r, moved)), src), []);
});

test('task 7: every row names a line that exists and holds its quoted key words', () => {
  const { text, rows, src } = load();
  assert.deepEqual(checks.linesHoldPhrases(rows, src), []);
  // wrong register: line numbers left one off after CLAUDE.md gained a line
  const r = rows.find((x) => x.id === 'CL-1');
  const shifted = r.raw.replace(`CLAUDE.md:${r.line},`, `CLAUDE.md:${r.line + 1},`);
  assert.notDeepEqual(checks.linesHoldPhrases(parseRows(mutateRow(text, r, shifted)), src), []);
});

test('task 7: Core Behavior Rules 1 to 12 each have a row', () => {
  const { text, rows, src } = load();
  assert.deepEqual(checks.coreRulesCovered(rows, src), []);
  // wrong register: rule 9 (device naming) left out
  const r9 = rows.filter((r) => r.file === SOURCES.CL && lines(src[SOURCES.CL])[r.line - 1].startsWith('9. **'));
  assert.ok(r9.length > 0);
  assert.notDeepEqual(checks.coreRulesCovered(parseRows(r9.reduce((t, r) => mutateRow(t, r, ''), text)), src), []);
});

test('task 7: every numbered answer-format section has a row', () => {
  const { text, rows, src } = load();
  assert.deepEqual(checks.sectionsCovered(rows, src), []);
  // wrong register: section 6 (the short example) left out because it looks like no rule
  const s6 = rows.filter((r) => r.id.startsWith('AF-6.'));
  assert.ok(s6.length > 0);
  assert.notDeepEqual(checks.sectionsCovered(parseRows(s6.reduce((t, r) => mutateRow(t, r, ''), text)), src), []);
});

test('task 7: the register holds no long dash', () => {
  const { text } = load();
  assert.deepEqual(checks.noLongDash(text), []);
  // wrong register: a sentence pasted from the security doctrine with its em dash
  assert.notDeepEqual(checks.noLongDash(`${text}\nSR-2 — Destructive action gate\n`), []);
});

test('task 7: no example shares six words in a row with a dev, lane, corpus or desk case', () => {
  const { text, rows, cases } = load();
  assert.deepEqual(checks.examplesMatchNoCase(rows, cases), []);
  // wrong register: an example lifted from the judged dev set's first case
  const dev = JSON.parse(read(CASE_FILES[0]).split('\n')[0]).ticket;
  const r = rows[rows.length - 1]; const cells = [...r.cells]; cells[6] = dev;
  assert.notDeepEqual(checks.examplesMatchNoCase(parseRows(mutateRow(text, r, `| ${cells.join(' | ')} |`)), cases), []);
});

// Batch 16, task 21. Wrong register it catches: the Slack front door's rule left out (no SL row); an SL row whose second
// reference points at a line that no longer holds its words (only the first reference checked); an SL row that cites a
// file outside the front door; and an SL example lifted from a Slack thread case (the thread cases not searched).
test('task 21: SL rows cite the Slack front door files, every reference in a row holds its words, and no example is a thread case', () => {
  const { text, rows, src, cases } = load();
  const sl = rows.filter((r) => r.id.startsWith('SL-'));
  assert.ok(sl.length > 0, 'an SL row');
  assert.deepEqual([...checks.shape(sl), ...checks.idsMatchFiles(sl, src), ...checks.linesHoldPhrases(sl, src), ...checks.examplesMatchNoCase(sl, cases)], []);
  const r = sl.find((x) => x.refs.length > 1);
  assert.ok(r, 'an SL row with two references');
  const last = r.refs[r.refs.length - 1];
  assert.notDeepEqual(checks.linesHoldPhrases(parseRows(mutateRow(text, r, r.raw.replace(`${last.file}:${last.line},`, `${last.file}:${last.line + 1},`))), src), []);
  assert.notDeepEqual(checks.idsMatchFiles(parseRows(mutateRow(text, r, r.raw.replace(`(${r.file}:`, '(CLAUDE.md:'))), src), []);
  const thread = words(read('scripts/eval/thread/dev-threads.jsonl').split('\n')[0]).slice(10, 22).join(' ');
  const cells = [...r.cells]; cells[6] = thread;
  assert.notDeepEqual(checks.examplesMatchNoCase(parseRows(mutateRow(text, r, `| ${cells.join(' | ')} |`)), cases), []);
});

// Batch 14, task 7: CLAUDE.md points to the register and did not grow for it. Wrong implementation caught: a pointer
// added by appending a line (CLAUDE.md larger than the 19,722 bytes it had when batch 14 began), or no pointer at all.
test('batch 14: CLAUDE.md names docs/aegis/rules-register.md and is no larger than the 19,722 bytes it had when batch 14 began', () => {
  const text = fs.readFileSync(path.join(ROOT, 'CLAUDE.md'), 'utf8');
  assert.match(text, /`docs\/aegis\/rules-register\.md`/);
  assert.ok(Buffer.byteLength(text) <= 19722, `CLAUDE.md is ${Buffer.byteLength(text)} bytes`);
});

// Batch 16, task 22, fix round 2. Wrong register it catches: a Slack row that leans on a rule of the repository ("already asked
// by ...") and names a line that does not hold it, or that moved. The sources stand in the row's why cell.
test('task 22, round 2: every line a Slack row names as its source, in its why cell, holds the quoted words', () => {
  const sources = (rows) => rows.flatMap((r) => [...(r.cells[3] || '').matchAll(/\(([\w./-]+\.md):(\d+), "([^"]+)"\)/g)].map((m) => ({ id: r.id, file: m[1], line: Number(m[2]), phrase: m[3] })));
  const wrong = (list) => list.filter((s) => !(lines(read(s.file))[s.line - 1] || '').includes(s.phrase)).map((s) => `${s.id}: ${s.file}:${s.line} does not hold "${s.phrase}"`);
  const all = sources(load().rows.filter((r) => r.id.startsWith('SL-')));
  for (const id of ['SL-15', 'SL-16', 'SL-17']) assert.ok(all.some((s) => s.id === id), `${id} names no source`);
  assert.deepEqual(wrong(all), []);
  assert.notDeepEqual(wrong([{ ...all[0], line: all[0].line + 1 }]), []);
});
