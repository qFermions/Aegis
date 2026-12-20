'use strict';
// examples-vs-cases.js: batch 13, tasks 3 and 4, in the manner of batch 12d's examples-vs-cases.txt. Each key phrase of
// every example this batch's lane builder wrote (the two lookup rules, the task 4 rules, the networking README's
// lookup example) and of the twenty invented test tickets, searched without regard to case in the dev case file, every
// file under the four lane case folders (docs/aegis/batch12/lanes/) and every file under the desk's customers folder.
// Counts of matching lines only; no case text is printed. Exit 1 when any phrase is found.
const fs = require('node:fs');
const path = require('node:path');

const repo = path.resolve(__dirname, '..', '..', '..', '..', '..', '..');
const PHRASES = {
  'task 3, rule 1 example (answer-format section 10)': ['rota site', 'rota.example.net', 'security warning on our rota'],
  'task 3, rule 2 example (answer-format section 10)': ['Object Lock', 'governance mode', 'locked backup version', 'BypassGovernanceRetention'],
  'networking README lookup example': ['null MX', 'takes no mail'],
  'task 4, every change (answer-format section 2)': ['team calendar', '12 of its events', 'calendar is renamed', 'event count', "one person's access to one mailbox"],
  'task 4, rule a (escalation)': ["printer's admin page", 'open to the internet for a week', 'who holds its admin password'],
  'task 4, rule c (contain first)': ['outgoing-mail relay', 'relay password', 'public forum', 'notification mail'],
  'task 4, who else and what left': ['disk image was copied', 'team share', 'copies taken of the image'],
  'task 4, Incident severity and preserve': ['one account confirmed taken over', 'scheduled task', 'run history', 'event log keeps about a week'],
  'task 4, how wide in an Engineer answer': ["on one site's path", 'a web lookup of the service'],
  'task 4, Engineer evidence read and recommendation': ['report.py', 'build_totals', 'EPIPE', 'ECONNRESET', 'second maintainer'],
  'task 4, rule b (approver)': ['monitoring tool cannot create a firewall rule', 'company-wide baseline', "baseline's owner"],
  'task 4, Ask first': ['warehouse team', 'label server'],
  'task 4, software test first': ['test_totals_with_empty_month', 'empty month', 'ZeroDivisionError'],
  'test tickets, set A': ['uptime monitor', 'renewed it last Tuesday', 'domain does not accept mail', 'Revoke sessions', 'Outlook on her phone', 'signed as the payroll team', 'payroll-check.example.net', 'nightly database exports', 'lifecycle rule', 'price feed', 'chalk', '9.9.9', 'actions/cache', 'start cold'],
  'test tickets, set B': ['Your connection is not private', 'customer portal', 'band steering', 'barcode scanners', 'CVE-2024-3400', 'GlobalProtect', 'HR Survey', 'hr-survey.example.net', 'invoice emails', 'CronJob', 'build servers', 'unable to get local issuer', 'exampleorg-ledger', 'private index', 'dependabot.yml', 'one pull request a week'],
  'test tickets, set C': ['lands on the old server', '198.51.100.20', 'certificate transparency', 'Example Trust', 'cert-manager', 'web-tls', 'checkout step', 'returned error: 500'],
};

function filesUnder(dir) {
  const out = [];
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) out.push(...filesUnder(p));
    else out.push(p);
  }
  return out;
}
const SOURCES = {
  'dev-cases.jsonl': [path.join(repo, 'scripts', 'eval', 'judged', 'dev-cases.jsonl')],
  'lane case files': filesUnder(path.join(repo, 'docs', 'aegis', 'batch12', 'lanes')),
  'scripts/demo/customers': filesUnder(path.join(repo, 'scripts', 'demo', 'customers')),
};
const text = Object.fromEntries(Object.entries(SOURCES).map(([k, files]) => [k, files.flatMap((f) => fs.readFileSync(f, 'utf8').toLowerCase().split('\n'))]));

const out = ['Do the examples and test tickets of batch 13 (tasks 3 and 4) come from a case or a desk ticket? Each key phrase, searched without regard to case in the dev case file, every file under the four lane case folders (docs/aegis/batch12/lanes/) and every file under the desk\'s customers folder. Counts of matching lines only; no case text is printed. A phrase of an example must match nothing (exit 1 otherwise); a test ticket\'s phrase that matches is listed with the file it matches in, by name, and the case id when it is a case line.'];
out.push(`Files searched: dev-cases.jsonl 1, lane case files ${SOURCES['lane case files'].length}, scripts/demo/customers ${SOURCES['scripts/demo/customers'].length}.`);
let exampleHits = 0;
let ticketHits = 0;
const where = (p) => Object.values(SOURCES).flat().filter((f) => fs.readFileSync(f, 'utf8').toLowerCase().includes(p.toLowerCase())).map((f) => {
  const rel = path.relative(repo, f);
  if (!f.endsWith('.jsonl')) return rel;
  const ids = fs.readFileSync(f, 'utf8').split('\n').filter((l) => l.toLowerCase().includes(p.toLowerCase())).map((l) => { try { return JSON.parse(l).id; } catch { return '?'; } });
  return `${rel} (case ${ids.join(', ')})`;
});
for (const [group, phrases] of Object.entries(PHRASES)) {
  out.push(`${group}:`);
  const ticket = group.startsWith('test tickets');
  for (const p of phrases) {
    const counts = Object.entries(text).map(([k, lines]) => [k, lines.filter((l) => l.includes(p.toLowerCase())).length]);
    const n = counts.reduce((s, [, c]) => s + c, 0);
    if (ticket) ticketHits += n; else exampleHits += n;
    out.push(`"${p}": ${counts.map(([k, c]) => `${k} ${c}`).join(', ')}${n && ticket ? `; in ${where(p).join('; ')}` : ''}`);
  }
}
out.push(exampleHits ? `EXAMPLE PHRASES FOUND: ${exampleHits} lines` : 'No phrase of an example appears in any case file or customer file.');
out.push(`Test ticket phrases found: ${ticketHits} lines (listed above with their files).`);
console.log(out.join('\n'));
if (exampleHits) process.exitCode = 1;
