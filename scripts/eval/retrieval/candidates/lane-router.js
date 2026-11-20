'use strict';
// lane-router.js: the "lane-router" retrieval candidate (batch 14, task 6).
//
// It reads the words of the ticket and its evidence, scores every runbook (.claude/commands/*.md) and every lane
// file (knowledge/<lane>/*.md) by the words of its name, description and headings (BM25: rarer words weigh more),
// adds a bonus when a ticket word is in a runbook's name, picks the lane whose two best files score highest, and
// names that lane, its index file and the three best files above the ticket. A runbook belongs to the lane whose
// README lists it, unless the README introduces it as an existing runbook; every other runbook is helpdesk. Only
// repository text is read, at call time, cached per repoRoot. The ticket and evidence are data: they only ever change scores, never the words written. No clock, no
// randomness, sorted reads and fixed tie-breaks, so the same ticket gives the same answer.

const fs = require('node:fs');
const path = require('node:path');

const STOP = new Set(`a about above after again against all also am an and any are as at be because been before being
below between both but by can cannot could did do does doing down during each few for from further had has have having
he her here hers him his how i if in into is it its itself just let me more most my no nor not now of off on once only or
other our ours out over own same she should so some such than that the their them then there these they this those
through to too under until up very was we were what when where which while who whom why will with would you your yours
yourself don doesn didn isn wasn aren won couldn shouldn wouldn ll ve re im hi hello hey please thanks thank help need
needs want wants anyone someone something anything thing things everyone everything really still ok okay issue issues
problem problems`.split(/\s+/));
const K1 = 1.2;
const B = 0.75;
const NAME_WEIGHT = 2; // a ticket word in a runbook's name (or a README's lane name) adds twice its rarity
const LANE_TOP = 2; // a lane is scored by its two best files

// shortcut: a crude suffix stripper (plural, -ing, -ed, final e); a real stemmer only if recall shows it matters.
function stem(w) {
  if (w.length > 4 && w.endsWith('ies')) w = w.slice(0, -3) + 'y';
  else if (/(x|ch|sh|ss)es$/.test(w)) w = w.slice(0, -2);
  else if (w.length > 3 && w.endsWith('s') && !/(ss|us|is)$/.test(w)) w = w.slice(0, -1);
  if (w.length > 5 && w.endsWith('ing')) w = w.slice(0, -3);
  else if (w.length > 4 && w.endsWith('ed')) w = w.slice(0, -2);
  if (w.length > 4 && w.endsWith('e')) w = w.slice(0, -1);
  return w;
}

// Placeholder tokens such as [FIRST_NAME] or [@Aegion_DOMAIN] are dropped before the words are split; a hyphenated
// word also counts joined, so "Wi-Fi" meets "wifi".
function words(text) {
  const t = String(text || '').replace(/\[@?[A-Za-z0-9_#@.-]+\]/g, ' ').toLowerCase();
  const joined = (t.match(/[a-z0-9]+(?:-[a-z0-9]+)+/g) || []).map((w) => w.replace(/-/g, ''));
  return `${t} ${joined.join(' ')}`.split(/[^a-z0-9]+/)
    .filter((w) => w.length > 1 && !STOP.has(w)).map(stem);
}

// Markdown headings outside code fences (a "# ..." line inside a fence is a shell or PowerShell comment).
function headings(text) {
  const out = [];
  let fence = false;
  for (const line of text.split('\n')) {
    if (/^\s*(```|~~~)/.test(line)) fence = !fence;
    else if (!fence && /^#{1,6} /.test(line)) out.push(line.replace(/^#+ /, ''));
  }
  return out;
}

const cache = new Map();

function corpus(repoRoot) {
  if (cache.has(repoRoot)) return cache.get(repoRoot);
  const read = (rel) => fs.readFileSync(path.join(repoRoot, rel), 'utf8');
  const list = (rel) => fs.readdirSync(path.join(repoRoot, rel)).filter((f) => f.endsWith('.md')).sort();
  const raw = [];
  const owner = new Map();
  const lanes = fs.readdirSync(path.join(repoRoot, 'knowledge')).sort()
    .filter((d) => fs.existsSync(path.join(repoRoot, 'knowledge', d, 'README.md')));
  for (const lane of lanes) {
    const dir = `knowledge/${lane}`;
    const readme = read(`${dir}/README.md`);
    const tableRow = new Map();
    const covers = [];
    let existing = false;
    let inCovers = false;
    for (const line of readme.split('\n')) {
      const row = line.match(/^\|\s*`([\w.-]+\.md)`\s*\|([^|]*)\|/);
      if (row) tableRow.set(row[1], row[2]);
      if (/^#{1,6} /.test(line)) inCovers = /\bcovers\b/i.test(line);
      else if (inCovers) covers.push(line);
      // A table inherits the paragraph above it: "Existing runbooks that this lane routes to" stays helpdesk.
      if (line.trim() && !line.startsWith('|')) existing = /^existing\b/i.test(line.trim());
      if (!existing) for (const m of line.matchAll(/`\/([a-z0-9-]+)`/g)) if (!owner.has(m[1])) owner.set(m[1], lane);
    }
    for (const file of list(dir)) {
      const isIndex = file === 'README.md';
      const name = (isIndex ? lane : file.slice(0, -3)).replace(/-/g, ' ');
      // A lane file's name is its role (method, sources), not its topic: only the README's lane name gets the bonus.
      raw.push({ path: `${dir}/${file}`, lane, isIndex, topic: isIndex ? name : '',
        text: [name, tableRow.get(file) || '', ...(isIndex ? covers : []), ...headings(read(`${dir}/${file}`))].join('\n') });
    }
  }
  for (const file of list('.claude/commands')) {
    const text = read(`.claude/commands/${file}`);
    const slug = file.slice(0, -3);
    const name = slug.replace(/-/g, ' ');
    const description = (text.match(/^description:\s*(.*)$/m) || [])[1] || '';
    raw.push({ path: `.claude/commands/${file}`, lane: owner.get(slug) || 'helpdesk', isIndex: false, topic: name,
      text: [name, description, ...headings(text)].join('\n') });
  }
  const df = new Map();
  const docs = raw.map((d) => {
    const tf = new Map();
    const ws = words(d.text);
    for (const w of ws) tf.set(w, (tf.get(w) || 0) + 1);
    for (const w of tf.keys()) df.set(w, (df.get(w) || 0) + 1);
    return { path: d.path, lane: d.lane, isIndex: d.isIndex, tf, len: ws.length, topic: new Set(words(d.topic)) };
  });
  const avg = docs.reduce((s, d) => s + d.len, 0) / docs.length;
  const idf = new Map([...df].map(([w, n]) => [w, Math.log(1 + (docs.length - n + 0.5) / (n + 0.5))]));
  const built = { docs, idf, avg, lanes: [...lanes, 'helpdesk'] };
  cache.set(repoRoot, built);
  return built;
}

// The route: { lane, index, files } or null when nothing scores.
function route({ ticket, evidence }, repoRoot) {
  const { docs, idf, avg, lanes } = corpus(repoRoot);
  const query = [...new Set(words(`${ticket || ''}\n${evidence || ''}`))].sort(); // each word counts once
  const scored = docs.map((d) => {
    let base = 0;
    let bonus = 0;
    for (const w of query) {
      const f = d.tf.get(w);
      if (f) base += idf.get(w) * (f * (K1 + 1)) / (f + K1 * (1 - B + B * d.len / avg));
      if (d.topic.has(w)) bonus += NAME_WEIGHT * idf.get(w);
    }
    return { ...d, base, score: base + bonus };
  }).filter((d) => d.score > 0).sort((a, b) => b.score - a.score || (a.path < b.path ? -1 : 1));
  if (!scored.length) return null;
  // Lane: the plain BM25 sum of its two best files. Without the name bonus, because generic runbook names ("issue",
  // "reset", "admin") are nearly all helpdesk; two files, so helpdesk's hundred runbooks cannot win by number alone.
  let lane = null;
  let best = -1;
  for (const l of lanes) {
    const sum = scored.filter((d) => d.lane === l).map((d) => d.base).sort((a, b) => b - a).slice(0, LANE_TOP)
      .reduce((s, x) => s + x, 0);
    if (sum > best) { best = sum; lane = l; }
  }
  const index = lane === 'helpdesk' ? null : `knowledge/${lane}/README.md`;
  return { lane, index, files: scored.filter((d) => !d.isIndex).slice(0, 3).map((d) => d.path) };
}

function prepare({ ticket, evidence } = {}, { repoRoot } = {}) {
  const r = route({ ticket, evidence }, repoRoot);
  if (!r) return '';
  const lane = r.index ? `lane ${r.lane}; lane index ${r.index}.` : 'lane helpdesk (no lane module).';
  // Only a README scored (its coverage list has words no other file has): the index is the whole pointer.
  const open = r.files.length ? ` Open first: ${r.files.join(', ')}.` : '';
  return `Lane router (from the runbook and lane text, not the ticket): ${lane}${open} `
    + 'A starting point only: if these do not cover the ticket, search as usual.';
}

module.exports = {
  name: 'lane-router',
  description: 'Deterministic router: scores the runbooks and lane files by the words of their name, description and '
    + 'headings against the ticket and evidence words, then names the lane (or helpdesk), its index file and at most '
    + 'three files to open first above the ticket.',
  files: [],
  prepare,
};
