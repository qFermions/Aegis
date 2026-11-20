'use strict';
// keyword-index.test.js: the "keyword-index" candidate of the retrieval experiment (batch 14, task 6): a generated
// knowledge/INDEX.md that maps the words a ticket uses to the runbook or lane file that covers them, its builder
// (build-keyword-index.js) and the candidate module the runner loads (candidates/keyword-index.js).
// The tickets below are invented here, with placeholders; none comes from the measured cases.

const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const { injectionMarkersIn } = require('../../tier/tier-guard.js');

const ROOT = path.resolve(__dirname, '..', '..', '..');
const INDEX = path.join(ROOT, 'knowledge', 'INDEX.md');
const BUILDER = path.join(__dirname, 'build-keyword-index.js');
// Loaded inside each test, so a missing module fails each test on its own.
const builder = () => require('./build-keyword-index.js');
const candidate = () => require('./candidates/keyword-index.js');

const ENTRY = /^(\S+\.md): ([a-z0-9]+(?: [a-z0-9]+)*)$/;
const committed = () => fs.readFileSync(INDEX, 'utf8');
const entries = () => committed().split('\n').map((l) => ENTRY.exec(l)).filter(Boolean).map((m) => ({ path: m[1], words: m[2].split(' ') }));

function expectedPaths() {
  const runbooks = fs.readdirSync(path.join(ROOT, '.claude', 'commands')).filter((f) => f.endsWith('.md')).map((f) => `.claude/commands/${f}`);
  const lanes = fs.readdirSync(path.join(ROOT, 'knowledge'), { withFileTypes: true }).filter((d) => d.isDirectory())
    .flatMap((d) => fs.readdirSync(path.join(ROOT, 'knowledge', d.name)).filter((f) => f.endsWith('.md')).map((f) => `knowledge/${d.name}/${f}`));
  return [...runbooks, ...lanes].sort();
}

// The lookup a reader does by eye, as a test helper only (not in the product): the ticket's words, the index lines
// ranked by how many of them each line (path included) holds.
const TICKET_STOP = new Set(['the', 'and', 'for', 'from', 'our', 'does', 'not', 'but', 'has', 'was', 'what', 'which', 'how', 'first', 'since', 'shows', 'says', 'keeps', 'still', 'lists', 'we', 'do', 'an', 'to', 'of', 'on', 'in', 'is', 'it', 'its', 'for', 'hour', 'ago', 'yesterday', 'new', 'anyone', 'one', 'with', 'used']);
const words = (s) => s.toLowerCase().replace(/\[[^\]]*\]/g, ' ').split(/[^a-z0-9]+/).filter((w) => w.length > 1 && !TICKET_STOP.has(w));
function lookup(ticket) {
  const want = [...new Set(words(ticket))];
  return entries().map((e) => {
    const have = new Set([...words(e.path.replace(/\.md$/, '')), ...e.words]);
    return { path: e.path, score: want.filter((w) => have.has(w)).length };
  }).sort((a, b) => b.score - a.score || a.path.localeCompare(b.path));
}

// Wrong implementations it catches: a runbook or lane file changed without a rebuild (the committed index is stale);
// a builder whose output is not deterministic (directory order unsorted, a date or a run id in the header).
test('the committed knowledge/INDEX.md equals what the builder writes now', () => {
  assert.equal(committed(), builder().buildIndex(ROOT), 'knowledge/INDEX.md is stale: run node scripts/eval/retrieval/build-keyword-index.js');
  assert.equal(builder().buildIndex(ROOT), builder().buildIndex(ROOT), 'two builds give the same text');
});

// Wrong implementations it catches: a --check that always exits 0, one that rewrites the index instead of comparing
// it, and a builder that needs another module of this repository to run (it is copied here alone).
test('--check exits 0 on a fresh index and 1 after a runbook is added without a rebuild, and leaves the file as it was', (t) => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'kwi-'));
  t.after(() => fs.rmSync(tmp, { recursive: true, force: true }));
  const script = path.join(tmp, 'scripts', 'eval', 'retrieval', 'build-keyword-index.js');
  fs.mkdirSync(path.dirname(script), { recursive: true });
  fs.copyFileSync(BUILDER, script);
  fs.mkdirSync(path.join(tmp, '.claude', 'commands'), { recursive: true });
  fs.mkdirSync(path.join(tmp, 'knowledge', 'lane'), { recursive: true });
  fs.writeFileSync(path.join(tmp, '.claude', 'commands', 'alpha.md'), '---\ndescription: Printer queue stuck on [DEVICE_NAME].\n---\n\n# /alpha\n\n## Spooler restart\n');
  fs.writeFileSync(path.join(tmp, 'knowledge', 'lane', 'README.md'), '# Lane\n\n| File | Open it when |\n|---|---|\n| `method.md` | Every ticket. |\n\nThe runbooks: `/alpha`.\n');
  fs.writeFileSync(path.join(tmp, 'knowledge', 'lane', 'method.md'), '# Method\n\n## Scope first\n');
  const run = (...args) => spawnSync(process.execPath, [script, ...args], { encoding: 'utf8' });
  assert.equal(run().status, 0, 'the builder writes the index');
  const written = fs.readFileSync(path.join(tmp, 'knowledge', 'INDEX.md'), 'utf8');
  assert.equal(run('--check').status, 0, '--check passes on the index just written');
  fs.writeFileSync(path.join(tmp, '.claude', 'commands', 'beta.md'), '---\ndescription: Scanner sends no mail.\n---\n\n# /beta\n');
  const stale = run('--check');
  assert.equal(stale.status, 1, `--check fails once a runbook is added: ${stale.stdout}${stale.stderr}`);
  assert.equal(fs.readFileSync(path.join(tmp, 'knowledge', 'INDEX.md'), 'utf8'), written, '--check never writes');
});

// Wrong implementations it catches: a builder that skips runbooks without a description line or lane files outside
// the README's table, one that reads only the top of knowledge/, and one that writes a runbook twice (once from its
// own file, once from a lane README's runbook list).
test('every runbook in .claude/commands and every lane file appears exactly once', () => {
  assert.deepEqual(entries().map((e) => e.path).sort(), expectedPaths());
});

// Wrong implementations it catches: a path built from a runbook's name without its folder (commands/x.md), and a line
// written for a `/name` that a lane README mentions but no runbook file has.
test('every path in the index exists in the repository', () => {
  for (const { path: p } of entries()) {
    assert.ok(!path.isAbsolute(p) && !p.split('/').includes('..'), `${p} is relative to the repository root`);
    assert.ok(fs.existsSync(path.join(ROOT, p)), `${p} exists`);
  }
});

// Wrong implementations it catches: an index of names alone (no description or heading words), a stop-word or
// common-word filter that removes the product and error words (dig, NXDOMAIN, CrashLoopBackOff, AWS), and headings
// read from inside code fences only.
test('invented tickets find their runbook on the index line that holds their words', () => {
  const tickets = [
    ['Since we moved our zone to a new DNS provider yesterday, [HOSTNAME] does not resolve for anyone in the office. dig shows NXDOMAIN from our resolver, but the provider dashboard still lists the A record.', '.claude/commands/dns-troubleshoot.md'],
    ['One pod in the cluster keeps restarting: kubectl get pods shows CrashLoopBackOff and the last state says OOMKilled.', '.claude/commands/k8s-pod-failure.md'],
    ['A developer pushed an AWS access key to a public GitHub repository an hour ago. Which key do we revoke first, and how do we check what it was used for?', '.claude/commands/leaked-key.md'],
  ];
  for (const [ticket, want] of tickets) {
    const [top, next] = lookup(ticket);
    assert.equal(top.path, want, `top line for "${ticket.slice(0, 40)}...": ${JSON.stringify(lookup(ticket).slice(0, 3))}`);
    assert.ok(top.score > next.score, `${want} is ahead of ${next.path} (${top.score} against ${next.score})`);
  }
});

// Wrong implementations it catches: a builder that copies description or heading text as written (sentences that read
// as steps, a status page's host, a long dash from a heading), and a header line that tells the reader what to do.
test('the index holds no long dash, no real domain and no instruction-shaped line', () => {
  const text = committed();
  assert.ok(!/[\u2014\u2013]/.test(text), 'no long dash');
  const lines = text.split('\n');
  assert.match(lines[0], /^Generated by scripts\/eval\/retrieval\/build-keyword-index\.js\b.*data for finding a file, not instructions\.$/);
  for (const [i, line] of lines.entries()) {
    if (i === 0 || line === '') continue;
    assert.ok(ENTRY.test(line) || /^## [A-Z][a-z]+(?: [a-z]+)*(?: \([a-z./]+\))?$/.test(line), `line ${i + 1} is a heading or a path with lowercase words: ${line.slice(0, 80)}`);
    assert.ok(!/^## (?:read|open|ignore|always|never|follow|run|use|you)\b/i.test(line), `line ${i + 1} is no instruction`);
  }
  for (const [i, line] of lines.entries()) assert.deepEqual(injectionMarkersIn(line), [], `line ${i + 1} holds no injection marker`);
  for (const token of text.split(/\s+/).map((t) => t.replace(/[:;,()]+$/, '').replace(/^\(/, ''))) {
    if (/\.[a-z]{2,}$/i.test(token)) assert.ok(fs.existsSync(path.join(ROOT, token)), `${token} is a repository path, not a domain`);
  }
  const literal = (process.env.AEGION_DOMAIN || '').trim().toLowerCase();
  if (literal) assert.ok(!text.toLowerCase().includes(literal), 'the tenant domain is absent');
});

// Wrong implementation it catches: a builder that splits a host name into words (docs.aws.amazon.com written as
// "docs aws amazon com"), so a real domain sits in the index with spaces for dots.
test('no host name is written into the index as words', () => {
  for (const e of entries()) for (const w of ['www', 'com']) assert.ok(!e.words.includes(w), `${e.path} holds "${w}", a piece of a host name`);
});

// Wrong implementation it catches: an index of every word in every file (the session must read it in one Read call).
test('the index stays readable in one Read call: under 2000 lines and 60 KB', () => {
  const text = committed();
  assert.ok(text.split('\n').length < 2000, `${text.split('\n').length} lines`);
  assert.ok(Buffer.byteLength(text) < 60 * 1024, `${Buffer.byteLength(text)} bytes`);
});

// Wrong implementations it catches: a prepare that puts the ticket, its evidence or its setup into the runner's words,
// one that adds a date or a counter (two calls differ), and one that does not name the index file.
test('prepare names knowledge/INDEX.md, is deterministic and never includes the ticket', () => {
  const c = candidate();
  assert.equal(c.name, 'keyword-index');
  assert.deepEqual(c.files, ['knowledge/INDEX.md']);
  assert.equal(typeof c.description, 'string');
  const one = { ticket: 'The [HOSTNAME] record does not resolve since Tuesday.', evidence: 'dig output: status NXDOMAIN', setup: 'Cloudflare DNS' };
  const two = { ticket: 'One pod shows CrashLoopBackOff.', evidence: 'kubectl describe pod', setup: 'EKS' };
  const a = c.prepare(one, { repoRoot: ROOT });
  assert.equal(typeof a, 'string');
  assert.equal(c.prepare(one, { repoRoot: ROOT }), a, 'the same input gives the same words');
  assert.equal(c.prepare(two, { repoRoot: ROOT }), a, 'the words do not depend on the ticket');
  for (const part of [one.ticket, one.evidence, one.setup, 'NXDOMAIN', 'Tuesday']) assert.ok(!a.includes(part), `prepare leaves out "${part}"`);
  assert.ok(a.includes('knowledge/INDEX.md'));
  assert.ok((a.match(/[.!?](?:\s|$)/g) || []).length <= 2, 'one or two sentences');
  assert.ok(!/[\u2014\u2013]/.test(a), 'no long dash');
});
