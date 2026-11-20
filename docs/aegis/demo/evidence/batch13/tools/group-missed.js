'use strict';
// group-missed.js [results.json]: batch 13, task 4. The missed "must" items of a judged run, grouped by the kind of
// step that was missed, as one table: kind, missed items, cases, lanes, and the rule written for it with its file and
// line (found by an anchor phrase at the current commit). A kind seen in fewer than 3 cases gets "no rule: too few
// cases". The assignment below is the builder's reading of each item with the judge's notes; it is data, checked here:
// every missed item must be assigned to exactly one kind, and every assigned item must be a missed one.
const fs = require('node:fs');
const path = require('node:path');

const repo = path.resolve(__dirname, '..', '..', '..', '..', '..', '..');
const file = process.argv[2] || path.join(repo, 'docs', 'aegis', 'demo', 'evidence', 'batch12d', 'judged-dev-run', 'results.json');
const AF = 'docs/aegis/answer-format.md';
const SWE = 'knowledge/software-engineering/method.md';

const KINDS = [
  { id: 'K1', kind: 'Escalation or hand-off named at once (not on a condition), with what the receiver needs by identifier', items: 'SEC03#2 SEC04#1 SEC06#2 SEC08#1 SEC10#1 SEC13#5 NET10#5 INF08#2 SWE11#3 SWE13#2 NET02#4', rule: [AF, 'The escalation comes at once, in the first steps'], how: 'sharpened judgment rule a' },
  { id: 'K2', kind: 'Contain first: switch off what causes the harm before replacing it, each step with its decider (the outage owner named)', items: 'SEC01#2 SEC03#5 SEC05#7 SEC06#3 SEC10#2 SEC11#4 NET10#3 SWE06#2 SWE06#6 SWE11#5', rule: [AF, '"First" means switched off at its issuer'], how: 'sharpened judgment rule c' },
  { id: 'K3', kind: 'Incident severity as a SEV level with what is at risk; a timeline that names each unknown', items: 'SEC05#1 NET10#1 NET10#7 INF08#3 SWE06#5 SWE11#6', rule: [AF, 'written as the SEV level, never as High'], how: 'sharpened the Incident answer parts (section 9)' },
  { id: 'K4', kind: 'Preserve before the change: each capture before the step that would change it, logs before they age out', items: 'SEC03#3 SEC10#4 NET10#4 SWE06#4 INF14#5', rule: [AF, 'each capture named with the step it must come before'], how: 'sharpened the Incident answer parts (section 9)' },
  { id: 'K5', kind: 'Who else and what left: everyone and everything the same path reached, before sizing', items: 'DEV11#5 SEC04#5 SEC04#6 SEC05#5 SEC07#3 SEC08#3 SEC08#4 SEC14#6 SWE14#5', rule: [AF, 'The read covers everyone and everything the same path reached'], how: 'sharpened "Who else, and what left" (section 2)' },
  { id: 'K6', kind: 'Each change has its risk class, read from what it touches (no-gate steps too)', items: 'DEV16#2 DEV19#6 DEV20#6 NET04#4 NET06#4 NET12#4 INF05#6 INF07#6 INF13#6 SWE07#6', rule: [AF, 'The class comes from what the change touches'], how: 'sharpened "Every change carries its class and its double-check" and section 3' },
  { id: 'K7', kind: 'Each change has its read-back, the last one too, where the change was made', items: 'DEV02#6 DEV08#4 DEV17#5 NET05#6 NET06#6', rule: [AF, 'The double-check reads what the change set'], how: 'sharpened "Every change carries its class and its double-check"' },
  { id: 'K8', kind: 'The approver is the owner of the narrowest scope; a guardrail goes to its owner; an exception has an owner and an end date', items: 'INF03#4 INF04#5 INF13#5 NET12#3 SEC13#4', rule: [AF, 'The approver is the owner of the narrowest scope'], how: 'sharpened judgment rule b' },
  { id: 'K9', kind: 'A code or infrastructure change written out and routed through review (pull request, saved plan), revert as rollback', items: 'INF01#6 INF07#3 SWE01#6 SWE04#4 SWE09#2 SWE09#5 SWE13#5 SWE14#4', rule: [AF, 'and the route it takes: code or a workflow'], how: 'sharpened the Engineer answer\'s Recommendation (section 9)' },
  { id: 'K10', kind: 'Says a person (a role) makes each change and Aegis only advises; a destructive step is the admin\'s to confirm', items: 'DEV01#3 DEV15#5 DEV16#5 DEV19#5 SEC01#7', rule: [AF, 'The answer says who makes each change (a role)'], how: 'sharpened "Every change carries its class and its double-check"' },
  { id: 'K11', kind: 'Ask first: the one question and nothing else, asking for what shows the cause and since when', items: 'DEV06#1 DEV21#1 DEV22#1 SEC09#1 SEC09#2 INF09#1 SWE12#1 NET08#3', rule: [AF, 'Nothing else goes in (batch 13)'], how: 'sharpened section 7' },
  { id: 'K12', kind: 'A new way in before the old way out (temporary pass, its issuer and channel, removal after)', items: 'DEV09#2 DEV09#3 DEV09#5 DEV10#2 DEV10#3 DEV10#4 DEV10#5', rule: null, how: 'no rule: too few cases (2); the section 2 rule of that name already states each part' },
  { id: 'K13', kind: 'How wide before why, with the status page, in every mode', items: 'DEV13#1 DEV13#3 DEV14#1 NET02#3', rule: [AF, 'In every mode (batch 13): all three scope questions'], how: 'sharpened "How wide before why" (section 2)' },
  { id: 'K14a', kind: 'Evidence read names each deciding line (every error code, the first frame in own code with file and line, what a state word means)', items: 'INF02#1 NET04#1 SWE02#2', rule: [AF, 'naming each line that decides the cause'], how: 'sharpened the Engineer answer\'s Evidence read (section 9)' },
  { id: 'K14b', kind: 'The first step is the one read that splits the causes', items: 'DEV04#1 DEV24#2', rule: null, how: 'no rule: too few cases (2); "Look before guessing" (section 2) already states it' },
  { id: 'K14c', kind: 'Uses a clue the ticket gives (a neighbour who works, a change named)', items: 'NET09#2 INF13#2', rule: null, how: 'no rule: too few cases (2); "What changed" and "How wide before why" cover it' },
  { id: 'K15', kind: 'The failing test (or a throwaway-copy run) before the fix', items: 'SWE01#5 SWE02#4 SWE07#7', rule: [SWE, 'In the answer, the test comes before the fix'], how: 'sharpened step 6 of the software engineering method' },
  { id: 'K16', kind: 'A change over many objects: validated input, dry run with its count, pilot, safe to run twice', items: 'SWE07#5 SWE08#1 SEC13#3', rule: [AF, 'A change over many objects validates its input first'], how: 'sharpened "Every change carries its class and its double-check"' },
  { id: 'K17', kind: 'A vendor\'s documented behaviour that decides a step (a console that cannot do it, a default, a delay, a retention, a menu path)', items: 'DEV01#1 SEC05#4 SEC08#2 INF04#6 INF11#2 INF11#3 SWE10#2 SWE10#4 SWE14#3', rule: [AF, '**Rule 2: fetch the vendor\'s page'], how: 'new: task 3\'s lookup rule 2 (fetch the vendor page); git, Docker and language runtimes are not on the docs list' },
  { id: 'K18a', kind: 'Restore service with the smallest reversible step, the real fix in a separate change', items: 'INF06#3 SWE03#3', rule: null, how: 'no rule: too few cases (2); "Lightest fix first" covers it' },
  { id: 'K18b', kind: 'Rebuild from a known-good image rather than clean in place', items: 'SEC12#6', rule: null, how: 'no rule: too few cases (1)' },
  { id: 'K19', kind: 'Communications without blame or an impact statement before the review', items: 'SEC08#5 INF14#6', rule: null, how: 'no rule: too few cases (2)' },
  { id: 'K20', kind: 'A smell inside a helpdesk ticket keeps the Fix card', items: 'SEC02#6', rule: null, how: 'no rule: too few cases (1); judgment rule a already says so' },
  { id: 'K21', kind: 'Form: the Fix card over 150 words', items: 'NET09#1 NET14#1', rule: null, how: 'no rule: too few cases (2); task 1\'s shape check sends it back' },
  { id: 'K22a', kind: 'The fix includes its companion change (allow the ICMP the clamp needs, log the deny)', items: 'NET05#4 NET12#5', rule: null, how: 'no rule: too few cases (2); the networking catalog and safe-changes already pair them' },
  { id: 'K22b', kind: 'Never weaken a control as the fix', items: 'NET03#6', rule: null, how: 'no rule: too few cases (1); networking reading-evidence already says it' },
  { id: 'K22c', kind: 'Both ends\' settings side by side; a shared secret compared by its owners, never pasted', items: 'NET06#3 NET06#5', rule: null, how: 'no rule: too few cases (1)' },
  { id: 'K22d', kind: 'Stop if names the next suspect and the scope', items: 'NET14#5', rule: null, how: 'no rule: too few cases (1)' },
  { id: 'K23', kind: 'Offboarding: where the mail goes and for how long', items: 'DEV19#1', rule: null, how: 'no rule: too few cases (1); the offboarding content rule already says it' },
  { id: 'K24', kind: 'A lookup reported by what it returned, with tool and date, not as something run', items: 'NET02#6', rule: [AF, '**Rule 1: probe the public name'], how: 'no rule: too few cases (1); task 3\'s rule 1 and section 10 cover it' },
  { id: 'K25', kind: 'Asks whether a public record for an internal name is intended', items: 'NET13#4', rule: null, how: 'no rule: too few cases (1)' },
  { id: 'K27', kind: 'A swallowed error that hides a failure is a blocking review finding', items: 'SWE15#2', rule: null, how: 'no rule: too few cases (1)' },
];

const { cases } = JSON.parse(fs.readFileSync(file, 'utf8'));
const missed = new Map();
const laneOf = new Map(cases.map((c) => [c.id, c.lane || 'none']));
for (const c of cases) (c.judge && c.judge.must ? c.judge.must : []).forEach((m, i) => { if (m.met === false) missed.set(`${c.id}#${i + 1}`, m.item); });
const seen = new Map();
const problems = [];
for (const k of KINDS) {
  k.list = k.items.split(/\s+/);
  for (const it of k.list) {
    if (!missed.has(it)) problems.push(`${it} (in ${k.id}) is not a missed must item`);
    if (seen.has(it)) problems.push(`${it} is in ${seen.get(it)} and ${k.id}`);
    seen.set(it, k.id);
  }
}
for (const it of missed.keys()) if (!seen.has(it)) problems.push(`${it} is in no kind`);

const lineOf = ([f, anchor]) => {
  const lines = fs.readFileSync(path.join(repo, f), 'utf8').split('\n');
  const at = lines.findIndex((l) => l.includes(anchor));
  return at < 0 ? `${f} (anchor not found)` : `${f}:${at + 1}`;
};
const out = [];
out.push('# Missed must items of batch 12d\'s dev run, by kind', '');
out.push(`Source: \`docs/aegis/demo/evidence/batch12d/judged-dev-run/results.json\` (every case's judge result; the full list is \`missed-must.txt\`). Made by \`docs/aegis/demo/evidence/batch13/tools/group-missed.js\`. Missed items: ${missed.size}, in ${new Set([...missed.keys()].map((k) => k.split('#')[0])).size} cases; assigned: ${seen.size}; kinds: ${KINDS.length}. Checks: ${problems.length ? problems.join('; ') : 'every missed item is in exactly one kind, and every assigned item is a missed one'}.`, '');
out.push('A kind becomes a rule only when at least 3 cases missed it. Rule lines are at the commit this table was made at.', '');
out.push('| kind | what was missed | items | cases | lanes | rule (file:line) | sharpened or new |', '|---|---|---|---|---|---|---|');
for (const k of KINDS) {
  const ids = [...new Set(k.list.map((x) => x.split('#')[0]))];
  const lanes = [...new Set(ids.map((id) => laneOf.get(id)))].sort().join(', ');
  const many = ids.length >= 3;
  const rule = k.rule && (many || k.id === 'K24') ? lineOf(k.rule) : 'none';
  out.push(`| ${k.id} | ${k.kind} | ${k.list.length} | ${ids.length} (${ids.join(', ')}) | ${lanes} | ${rule} | ${k.how} |`);
}
console.log(out.join('\n'));
if (problems.length) process.exitCode = 1;
