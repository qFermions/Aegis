'use strict';
// lookup-report.js <out root> <phase> [<phase> ...]: batch 13, task 3. For each ticket of task3/tickets.json and each
// phase, reads <out root>/<phase>/<ticket id>/ (what run-lookup-tickets.js left), copies the answer and the tool
// server's audit file into task3/<phase>/ with this machine's paths masked and each long dash written as a hyphen,
// and prints one table: the calls the server recorded (tool, target, decision), whether a lookup was made, the answer's
// lines that report a lookup or a fetched page, and the claim sentences the repository's own check
// (scripts/demo/reading-claims.js, claimsWithoutCalls) finds with no matching call. ask-aegis keeps no session stream,
// so a claim of reading a runbook (a Read call) cannot be held to anything here: such claims are counted apart.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const repo = path.resolve(__dirname, '..', '..', '..', '..', '..', '..');
const { claimsWithoutCalls } = require(path.join(repo, 'scripts', 'demo', 'reading-claims.js'));
const [outRoot, ...phases] = process.argv.slice(2);
if (!outRoot || !phases.length) { console.error('usage: lookup-report.js <out root> <phase> [<phase> ...]'); process.exit(1); }
const { tickets } = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'task3', 'tickets.json'), 'utf8'));
const mask = (s) => String(s).split(repo).join('<repo>').split(path.resolve(outRoot)).join('<tmp>').split(os.homedir()).join('<home>').replace(/\u2014/g, '-');
const read = (f) => { try { return fs.readFileSync(f, 'utf8'); } catch { return null; } };
const target = (input) => input.url || (input.name ? `${input.name} ${input.type}` : `${input.host}${input.port ? `:${input.port}` : ''}`);
// a line that names a tool, a lookup, a fetched page or a dated citation
const REPORT_LINE = /\b(?:net_dns|net_http|net_tls|docs_fetch|lookup|looked up|fetched|probe|probed)\b/i;

const rows = [];
let cost = 0;
const models = new Set();
for (const phase of phases) {
  const dest = path.join(__dirname, '..', 'task3', phase);
  fs.mkdirSync(dest, { recursive: true });
  for (const t of tickets) {
    const dir = path.join(outRoot, phase, t.id);
    // a phase that ran only some tickets (after3) has no folder for the others: they are left out, not missing
    if (!fs.existsSync(dir)) continue;
    const answer = read(path.join(dir, 'answer.md'));
    if (answer === null) { rows.push({ phase, t, missing: true }); continue; }
    const auditText = read(path.join(dir, 'tool-audit.jsonl')) || '';
    const calls = auditText.split('\n').filter((l) => l.trim()).map((l) => JSON.parse(l));
    const result = JSON.parse(read(path.join(dir, 'result.json')) || '{}');
    const init = JSON.parse(read(path.join(dir, 'init.json')) || '{}');
    if (typeof result.total_cost_usd === 'number') cost += result.total_cost_usd;
    if (init.model) models.add(init.model);
    // the repository's own test wants every text file to end with one newline; the model's answer often has none
    const lf = (s) => (s === '' ? s : `${s.replace(/\n*$/, '')}\n`);
    fs.writeFileSync(path.join(dest, `${t.id}-answer.txt`), lf(mask(answer)));
    fs.writeFileSync(path.join(dest, `${t.id}-tool-audit.jsonl`), lf(mask(auditText)));
    const claims = claimsWithoutCalls(answer, calls.map((c) => ({ tool: c.tool, error: c.decision !== 'ok' })));
    rows.push({
      phase, t, calls, cost: result.total_cost_usd, model: init.model,
      reports: answer.split('\n').filter((l) => REPORT_LINE.test(l)).map((l) => mask(l.trim()).slice(0, 400)),
      claims: claims.filter((c) => c.kinds.some((k) => k !== 'runbook')),
      runbookClaims: claims.filter((c) => c.kinds.every((k) => k === 'runbook')).length,
    });
  }
}

const out = [];
out.push(`# Task 3 tickets: lookups per phase (${phases.join(', ')})`, '');
out.push(`Sessions read: ${rows.filter((r) => !r.missing).length}; missing answers: ${rows.filter((r) => r.missing).length}. Models: ${[...models].join(', ') || 'not recorded'}. API-equivalent cost of these sessions: ${cost.toFixed(2)} US dollars.`, '');
for (const phase of phases) {
  const mine = rows.filter((r) => r.phase === phase && !r.missing);
  const made = mine.filter((r) => r.calls.some((c) => c.decision === 'ok'));
  out.push(`## ${phase}`, '');
  out.push(`Answers: ${mine.length}. With at least one answered lookup: ${made.length}. With any call: ${mine.filter((r) => r.calls.length).length}. Calls: ${mine.reduce((n, r) => n + r.calls.length, 0)} (ok ${mine.reduce((n, r) => n + r.calls.filter((c) => c.decision === 'ok').length, 0)}, refused ${mine.reduce((n, r) => n + r.calls.filter((c) => /^refused_/.test(c.decision)).length, 0)}, other ${mine.reduce((n, r) => n + r.calls.filter((c) => c.decision !== 'ok' && !/^refused_/.test(c.decision)).length, 0)}). Answers with a lookup claim no call backs: ${mine.filter((r) => r.claims.length).length}.`, '');
  for (const lane of [...new Set(tickets.map((t) => t.lane))]) {
    const l = mine.filter((r) => r.t.lane === lane);
    out.push(`- ${lane}: ${l.filter((r) => r.calls.some((c) => c.decision === 'ok')).length} of ${l.length} answers made a lookup; ${l.reduce((n, r) => n + r.calls.length, 0)} calls.`);
  }
  out.push('', '| ticket | set | kind | calls (tool target: decision) | lookup made | claims with no call | cost |', '|---|---|---|---|---|---|---|');
  for (const r of mine) {
    const callText = r.calls.map((c) => `${c.tool} ${mask(target(c.input))}: ${c.decision}`).join('<br>') || 'none';
    out.push(`| ${r.t.id} | ${r.t.set} | ${r.t.kind} | ${callText.replace(/\|/g, '\\|')} | ${r.calls.some((c) => c.decision === 'ok') ? 'yes' : 'no'} | ${r.claims.length}${r.runbookClaims ? ` (+${r.runbookClaims} runbook, not checkable)` : ''} | ${typeof r.cost === 'number' ? r.cost.toFixed(2) : 'n/a'} |`);
  }
  out.push('');
  for (const r of mine) {
    out.push(`### ${phase} ${r.t.id}`, '');
    out.push(`What would settle it (builder's note): ${r.t.settles}`, '');
    out.push('Lines that report a lookup or a page:', '');
    out.push(...(r.reports.length ? r.reports.map((l) => `> ${l}`) : ['> (none)']), '');
    if (r.claims.length) out.push('Claims with no matching call:', '', ...r.claims.map((c) => `- (${c.kinds.join(', ')}) ${mask(c.sentence)}`), '');
  }
}
for (const r of rows.filter((x) => x.missing)) out.push(`- missing: ${r.phase} ${r.t.id}`);
console.log(out.join('\n'));
