#!/usr/bin/env node
'use strict';
// report.js: batch 16 task 19. Writes two evidence files about scripts/eval/thread/dev-threads.jsonl:
// counts.md (threads per lane, company, kind and turn count; unknown askers; images) and overlap.txt (for each turn,
// the most similar dev case and batch 15 demo message, and the top 10 scores).
// Run: node scripts/eval/thread/tools/report.js <output folder>
// Overlap method: content words are lower-case runs matching [a-z][a-z0-9-]{3,} minus the stopword list that
// apps/slack/demo/replay.js uses; the score is the Jaccard index of two word sets (shared words / all words). Each
// turn's own text is compared with each dev case's ticket (scripts/eval/judged/dev-cases.jsonl) and with each message
// of the batch 15 demo threads (apps/slack/demo/threads.json). The brief's bar: anything above 0.5 is rewritten.

const fs = require('node:fs');
const path = require('node:path');

const REPO = path.resolve(__dirname, '..', '..', '..', '..');
const STOP = new Set('about after again also and are because been before but can cannot could does doing from have here into just like more most much next not now only other over same since some still than that the their them then there these they this those through very want were what when where which while will with would your yours you'.split(' '));
const words = (s) => new Set((String(s).toLowerCase().match(/[a-z][a-z0-9-]{3,}/g) || []).filter((w) => !STOP.has(w)));
function jaccard(a, b) {
  if (!a.size && !b.size) return 0;
  let shared = 0;
  for (const w of a) if (b.has(w)) shared += 1;
  return shared / (a.size + b.size - shared);
}

function readJsonl(file) {
  return fs.readFileSync(file, 'utf8').split('\n').filter((l) => l.trim()).map((l) => JSON.parse(l));
}

function directories() {
  const dirs = {
    'demo-company': path.join(REPO, 'config', 'demo-company', 'directory.json'),
    'google-stack': path.join(REPO, 'scripts', 'eval', 'thread', 'companies', 'google-stack', 'directory.json'),
  };
  return Object.fromEntries(Object.entries(dirs).map(([id, f]) => [id, JSON.parse(fs.readFileSync(f, 'utf8'))]));
}

function table(title, head, rows) {
  return [`## ${title}`, '', `| ${head.join(' | ')} |`, `|${head.map(() => '---').join('|')}|`, ...rows.map((r) => `| ${r.join(' | ')} |`), ''].join('\n');
}

function counts(threads) {
  const dirs = directories();
  const lanes = [...new Set(threads.map((t) => t.lane))];
  const companies = Object.keys(dirs);
  const tally = (key) => threads.reduce((m, t) => ({ ...m, [key(t)]: (m[key(t)] || 0) + 1 }), {});
  const kinds = {};
  for (const t of threads) for (const k of t.kinds) kinds[k] = (kinds[k] || 0) + 1;
  const turnsBy = tally((t) => t.turns.length);
  const unknown = threads.filter((t) => !dirs[t.company][t.asker]);
  const images = threads.flatMap((t) => t.turns.map((x, i) => (x.image ? [t.id, `t${i + 1}`, x.image] : null)).filter(Boolean));
  const lookups = {};
  for (const t of threads) for (const x of t.turns) for (const l of x.expected.lookups) lookups[l] = (lookups[l] || 0) + 1;
  const modes = {};
  for (const t of threads) for (const x of t.turns) modes[x.expected.mode] = (modes[x.expected.mode] || 0) + 1;
  const total = threads.reduce((n, t) => n + t.turns.length, 0);
  return [
    '# Batch 16 task 19: development threads, counts',
    '',
    `Written by scripts/eval/thread/tools/report.js from scripts/eval/thread/dev-threads.jsonl: ${threads.length} threads, ${total} asker turns.`,
    '',
    table('Threads per lane and company', ['Lane', ...companies, 'Total'], lanes.map((l) => [l, ...companies.map((c) => threads.filter((t) => t.lane === l && t.company === c).length), threads.filter((t) => t.lane === l).length])),
    table('Threads per company', ['Company', 'Threads', 'Turns'], companies.map((c) => [c, threads.filter((t) => t.company === c).length, threads.filter((t) => t.company === c).reduce((n, t) => n + t.turns.length, 0)])),
    table('Threads per kind (a thread can carry several kinds)', ['Kind', 'Threads'], Object.entries(kinds).sort().map(([k, n]) => [k, n])),
    table('Threads per turn count', ['Asker turns', 'Threads'], Object.entries(turnsBy).sort().map(([k, n]) => [k, n])),
    table('Unknown askers (not in their company directory)', ['Thread', 'Company', 'Asker'], unknown.map((t) => [t.id, t.company, t.asker])),
    table('Images', ['Thread', 'Turn', 'Image'], images),
    table('Expected lookups (turns that expect each)', ['Lookup', 'Turns'], Object.entries(lookups).sort().map(([k, n]) => [k, n])),
    table('Expected mode (turns)', ['Mode', 'Turns'], Object.entries(modes).sort().map(([k, n]) => [k, n])),
  ].join('\n');
}

function overlap(threads) {
  const dev = readJsonl(path.join(REPO, 'scripts', 'eval', 'judged', 'dev-cases.jsonl')).map((c) => ({ id: c.id, w: words(c.ticket) }));
  const b15 = JSON.parse(fs.readFileSync(path.join(REPO, 'apps', 'slack', 'demo', 'threads.json'), 'utf8')).threads
    .flatMap((t) => t.messages.map((m, i) => ({ id: `${t.id}#m${i + 1}`, w: words(m.text) })));
  const rows = [];
  const all = [];
  for (const t of threads) {
    t.turns.forEach((turn, i) => {
      const id = `${t.id}-t${i + 1}`;
      const w = words(turn.text);
      const best = (set, label) => set.map((x) => ({ against: `${label} ${x.id}`, score: jaccard(w, x.w) })).sort((a, b) => b.score - a.score)[0];
      const d = best(dev, 'dev');
      const b = best(b15, 'b15');
      rows.push(`${id.padEnd(28)} ${d.against.padEnd(16)} ${d.score.toFixed(3)}   ${b.against.padEnd(36)} ${b.score.toFixed(3)}`);
      all.push({ id, ...d }, { id, ...b });
    });
  }
  const top = all.sort((a, b) => b.score - a.score).slice(0, 10);
  const over = all.filter((x) => x.score > 0.5);
  return [
    'Batch 16 task 19: overlap of each development thread turn with the dev cases and the batch 15 demo threads.',
    'Method: content words = lower-case runs matching [a-z][a-z0-9-]{3,}, minus the stopword list of apps/slack/demo/replay.js;',
    'score = Jaccard index of the two word sets. Each turn\'s own text against each dev case ticket',
    `(scripts/eval/judged/dev-cases.jsonl, ${dev.length} cases) and each batch 15 demo message (apps/slack/demo/threads.json, ${b15.length} messages).`,
    'Bar: a score above 0.5 means the turn is rewritten.',
    '',
    `${'turn'.padEnd(28)} ${'closest dev case'.padEnd(16)} score   ${'closest batch 15 message'.padEnd(36)} score`,
    ...rows,
    '',
    'Top 10 scores across both comparisons:',
    ...top.map((x, i) => `${String(i + 1).padStart(2)}. ${x.score.toFixed(3)}  ${x.id}  vs  ${x.against}`),
    '',
    `Turns above 0.5: ${over.length}${over.length ? ` (${over.map((x) => x.id).join(', ')})` : ''}`,
    '',
  ].join('\n');
}

function main() {
  const outDir = process.argv[2];
  if (!outDir) { console.error('usage: node scripts/eval/thread/tools/report.js <output folder>'); process.exit(2); }
  const threads = readJsonl(path.join(REPO, 'scripts', 'eval', 'thread', 'dev-threads.jsonl'));
  fs.mkdirSync(outDir, { recursive: true });
  fs.writeFileSync(path.join(outDir, 'counts.md'), counts(threads));
  fs.writeFileSync(path.join(outDir, 'overlap.txt'), overlap(threads));
  console.log(`wrote counts.md and overlap.txt to ${outDir}`);
}

if (require.main === module) main();
module.exports = { words, jaccard };
