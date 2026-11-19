'use strict';
// ladder-audit.test.js: lightest fix first, as a lint over every runbook (batch 9, task 8b).
//
// EXPECTED DECISION (written before ladder-audit.js)
// - A runbook section runs from a heading outside a code fence to the next one. A section is audited when it
//   holds a heavy gate: a SAFETY GATE whose R class is R3, or whose id or Effect line resets, wipes, erases,
//   deletes or re-registers.
// - It passes when a lighter step comes before its first heavy gate in the same section: a SAFETY GATE of R0
//   to R2 that is not heavy, a PREVIEW ONLY marker whose id is not heavy, or a line written as a step for this
//   ladder ("**User check:**", "**Lighter step:**", "**Try first:**"); or when the section has a line
//   "No lighter step: <reason>". Otherwise it fails, and the reason names the gate.
// - Microsoft and Google are separate rows of the audit, never one.
// Run: node --test scripts/lint/ladder-audit.test.js

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const ladder = require('./ladder-audit.js');

const gate = (id, r, effect, portal = true) => (portal
  ? [`<!-- SAFETY GATE [${id}] -->`, '- **Target:** [UPN]', `- **Effect:** ${effect}`, `- **Reversibility:** ${r}: as stated`, '- **Read-back:** none (a reason)']
  : ['```bash', `# SAFETY GATE [${id}]`, '# Target: [UPN]', `# Effect: ${effect}`, `# Reversibility: ${r}: as stated`, '# Read-back: none (a reason)', '```']).join('\n');

test('a section whose heavy gate comes after a lighter gate passes', () => {
  // catches: a lint that fails every section holding a heavy gate, lighter step or not
  const text = ['# X', '## Fix it', gate('x-signout', 'R1', 'sign the user out of every session'), '', gate('x-reset', 'R2', 'reset every authenticator')].join('\n');
  const [s] = ladder.auditText(text, 'x');
  assert.equal(s.verdict, 'pass', s.reason);
  assert.equal(s.heavy, 'x-reset');
});

test('a section whose first heavy gate has nothing lighter before it fails, and the reason names the gate', () => {
  // catches: a lint that counts a lighter step after the heavy gate, or one in another section
  const text = ['# X', '## Look', '**User check:** ask the user to sign in again.', '## Reset', gate('x-wipe', 'R3', 'wipe the device'), gate('x-signout', 'R1', 'sign the user out')].join('\n');
  const rows = ladder.auditText(text, 'x');
  assert.equal(rows.length, 1, 'only the section with a heavy gate is audited');
  assert.equal(rows[0].verdict, 'fail');
  assert.match(rows[0].reason, /x-wipe/);
});

test('a "No lighter step: <reason>" line passes the section, and an empty one does not', () => {
  // catches: a lint that ignores the escape line, or one that takes the bare words with no reason
  const ok = ['# X', '## Erase', 'No lighter step: the device is lost, so nothing on it can be signed out first.', gate('x-erase', 'R3', 'erase the Mac', false)].join('\n');
  assert.equal(ladder.auditText(ok, 'x')[0].verdict, 'pass');
  const empty = ['# X', '## Erase', 'No lighter step:', gate('x-erase', 'R3', 'erase the Mac', false)].join('\n');
  assert.equal(ladder.auditText(empty, 'x')[0].verdict, 'fail');
});

test('heavy means R3, or a reset, wipe, erase, delete or re-register in the id or the Effect line', () => {
  // catches: a lint that reads only the R class, so an R2 reset escapes the audit
  for (const [id, r, effect] of [['a-b', 'R3', 'turn off a policy'], ['a-reset', 'R2', 'x'], ['a-b', 'R2', 'deletes the device record'], ['a-b', 'R1', 're-register MFA methods'], ['a-erase', 'R1', 'x']]) {
    assert.equal(ladder.auditText(['## S', gate(id, r, effect)].join('\n'), 'x').length, 1, `${id} ${r} ${effect}`);
  }
  assert.equal(ladder.auditText(['## S', gate('a-signout', 'R1', 'sign out the user')].join('\n'), 'x').length, 0, 'a light gate alone is not audited');
});

test('a lighter PREVIEW ONLY marker or a user check counts; a heavy PREVIEW ONLY marker does not', () => {
  // catches: counting any marker as lighter, so a preview of a second wipe passes a wipe
  const preview = ['## S', 'PREVIEW ONLY [x-reauth-portal]: re-authenticate the user', gate('x-reset', 'R3', 'reset all')].join('\n');
  assert.equal(ladder.auditText(preview, 'x')[0].verdict, 'pass');
  const heavyPreview = ['## S', 'PREVIEW ONLY [x-wipe-preview]: wipe it', gate('x-reset', 'R3', 'reset all')].join('\n');
  assert.equal(ladder.auditText(heavyPreview, 'x')[0].verdict, 'fail');
  const userCheck = ['## S', '1. **User check:** restart the phone and open the app again.', gate('x-reset', 'R3', 'reset all')].join('\n');
  assert.equal(ladder.auditText(userCheck, 'x')[0].verdict, 'pass');
});

test('a heading inside a code fence does not start a section', () => {
  // catches: a fenced "# SAFETY GATE" or "# Effect:" comment read as a heading, splitting the section
  const text = ['## S', gate('x-signout', 'R1', 'sign out'), gate('x-erase', 'R3', 'erase the Mac', false)].join('\n');
  assert.equal(ladder.auditText(text, 'x')[0].verdict, 'pass');
});

test('Microsoft and Google are separate vendors, by runbook name', () => {
  // catches: one Microsoft-and-Google row hiding which vendor's runbooks fail
  assert.equal(ladder.vendorOf('gws-password-reset'), 'Google');
  assert.equal(ladder.vendorOf('password-reset'), 'Microsoft');
  assert.equal(ladder.vendorOf('okta-mfa-reset'), 'Okta');
  assert.equal(ladder.vendorOf('jamf-lock-erase'), 'Jamf');
  assert.equal(ladder.vendorOf('fleet-device-actions'), 'Fleet');
});

test('on the real runbooks, --check exits 0: the saved audit is fresh and the fixed scope passes', () => {
  // catches: a runbook edit that makes a section in SCOPE fail again, or an audit file left stale after an edit
  const out = [];
  const err = [];
  const code = ladder.main(['--check'], { out: (s) => out.push(s), err: (s) => err.push(s) });
  assert.equal(code, 0, err.join(''));
  assert.match(out.join(''), /the fixed scope passes/);
});

// Batch 9, found by the runbook fixes' review: the runbook's own name sat inside its gate ids, so a lock in
// /jamf-lock-erase ("jamf-lock-erase-lock-portal") read as an erase. A wrong implementation it catches: matching
// the heavy words against the whole id, runbook name included.
test('the runbook\'s own name in a gate id does not make the gate heavy', () => {
  const text = ['## Lock first', gate('jamf-lock-erase-lock-portal', 'R1', 'lock the Mac at its next check-in'), gate('jamf-lock-erase-wipe-portal', 'R3', 'erase the Mac')].join('\n');
  const [row] = ladder.auditText(text, 'jamf-lock-erase');
  assert.equal(row.heavy, 'jamf-lock-erase-wipe-portal', 'the lock is not the first heavy gate');
  assert.equal(row.verdict, 'pass', row.reason);
  assert.equal(ladder.auditText(text, 'other-runbook')[0].heavy, 'jamf-lock-erase-lock-portal', 'in a runbook of another name the words still count');
});

// Code review round 1 (batch 9), finding 9: a fenced twin inside a <details> block was filed under the last
// heading, so a Mac wipe's API twin was audited inside an iPhone Lost Mode phase. Wrong implementation it
// catches: sections split by headings only.
test('code review 1, finding 9: a <details> summary starts its own section', () => {
  const text = ['## Phase E: iPhone Lost Mode', '**User check:** look for the phone first.', gate('x-lost-mode-portal', 'R2', 'turn on Lost Mode'), '', '<details>', '<summary>API reference: wipe the Mac</summary>', '', gate('x-wipe-api', 'R3', 'erase the Mac', false), '</details>'].join('\n');
  const rows = ladder.auditText(text, 'x');
  const wipe = rows.find((r) => r.heavy === 'x-wipe-api');
  assert.equal(wipe.section, 'API reference: wipe the Mac');
  assert.equal(wipe.verdict, 'fail', 'the iPhone section\'s lighter steps do not count for it');
});

// Code review round 2 (batch 9), findings 1, 7 and 11: a twin in a <details> block lost the lighter steps of the
// section it sits in, and an escape line was pasted to pass; a "Try first" line that names no gate or phase made
// the desk row fail with nothing an answer could name. Wrong implementations they catch: a twin section that
// starts empty, and a Try first line counted as an admin step whatever it says.
test('code review 2: a <details> twin inherits the lighter steps listed before it; a Try first line is an admin step only when it names a gate or phase', () => {
  const text = ['## Wipe', 'PREVIEW ONLY [x-lock-preview]: lock it first.', gate('x-wipe-portal', 'R3', 'erase the device'), '', '<details>', '<summary>PowerShell: the wipe</summary>', '', gate('x-wipe', 'R3', 'erase the device', false), '</details>'].join('\n');
  const twin = ladder.auditText(text, 'x').find((r) => r.heavy === 'x-wipe');
  assert.equal(twin.verdict, 'pass', twin.reason);
  const events = ladder.sectionEvents(['## S', '**Try first:** keep the account suspended.', '**Try first:** Phase B, lock it.', '**Lighter step:** [x-signout-portal] signs the user out.'].join('\n'))[1].events;
  assert.deepEqual(events.map((e) => e.admin), [false, true, true]);
});

// Code review round 2 (batch 9), follow-up: a scripted R3 twin of a lighter portal gate stays heavy. Wrong
// implementation it catches: re-classing the twin by its portal twin's class.
test('code review 2: an R3 scripted twin stays heavy even when its portal twin is lighter', () => {
  const text = ['## Block', gate('x-block-portal', 'R2', 'block sign-in'), '', '<details>', '<summary>PowerShell</summary>', '', gate('x-block', 'R3', 'block sign-in and revoke', false), '</details>'].join('\n');
  assert.ok(ladder.auditText(text, 'x').some((r) => r.heavy === 'x-block'));
});

// Code review round 3 (batch 9), findings 4, 9, 10 and 13. Wrong implementations they catch: a block that inherits
// a phase's previews written after it; a same-section twin whose later steps are copied before the heavy gate;
// inheritance from the first heavy gate given to every gate of a scale block; twins matched by id suffix only.
test('code review 3: twins pair by the runbook\'s own read-back lines, each heavy gate inherits only its own twin\'s steps, and nothing after it counts', () => {
  const pairText = ['## Reset', '**User check:** sign in by hand.', 'PREVIEW ONLY [x-sspr-preview]: self-service reset.', gate('x-reset-cloud-portal', 'R3', 'reset the password'), '# HUMAN-RUN read-back of [x-reset-cloud-portal] or [x-cloud-reset]', '', '<details>', '<summary>PowerShell</summary>', '', gate('x-cloud-reset', 'R3', 'reset the password', false), '</details>'].join('\n');
  assert.equal(ladder.auditText(pairText, 'x').find((r) => r.heavy === 'x-cloud-reset').verdict, 'pass');
  const after = ['## Notify', 'PREVIEW ONLY [x-policy-preview]: change the policy.', '', '<details>', '<summary>Delete</summary>', '', gate('x-permanent-delete', 'R3', 'delete the message', false), '</details>'].join('\n');
  assert.equal(ladder.auditText(after, 'x').find((r) => r.heavy === 'x-permanent-delete').verdict, 'fail', 'a phase preview is not a delete\'s lighter step');
  const same = ['## S', '<details>', '<summary>API</summary>', '', gate('x-wipe', 'R3', 'erase', false), 'PREVIEW ONLY [x-lock]: lock it.', gate('x-wipe-portal', 'R3', 'erase'), '</details>'].join('\n');
  assert.equal(ladder.auditText(same, 'x').find((r) => r.heavy === 'x-wipe').verdict, 'fail', 'the lock comes after the wipe');
  const scale = ['## B', 'PREVIEW ONLY [x-unlock-preview]: unlock.', gate('x-reset-password-portal', 'R2', 'reset the password'), '## H', gate('x-delete-portal', 'R3', 'delete the user'), '', '<details>', '<summary>API, the scale version</summary>', '', gate('x-reset-password', 'R2', 'reset the password', false), gate('x-delete', 'R3', 'delete the user', false), '</details>'].join('\n');
  const del = ladder.sectionEvents(scale, 'x').flatMap((s) => s.events).find((e) => e.id === 'x-delete');
  assert.deepEqual((del.inherit || []).map((e) => e.id), [], 'the delete inherits nothing from Phase B');
});

// Batch 12d, task 5. Wrong implementation this catches: a lane runbook with no vendor prefix filed under
// Microsoft, so the audit's Microsoft row counts cloud, network and software runbooks that name no Microsoft system.
test('the 18 vendor-neutral lane runbooks of batch 12 are General, and each is a real runbook', () => {
  const lanes = {
    infrastructure: ['backup-restore-test', 'cloud-access-denied', 'cloud-cost-spike', 'cloud-network-block', 'k8s-pod-failure', 'linux-server-triage', 'terraform-plan-review'],
    networking: ['dns-troubleshoot', 'mtu-path-issue', 'tls-certificate', 'vpn-tunnel-down', 'zero-trust-block'],
    'software engineering': ['ci-failure', 'code-review-checklist', 'debug-stack-trace', 'dependency-problem', 'git-recovery', 'safe-script'],
  };
  const names = Object.values(lanes).flat();
  assert.equal(names.length, 18);
  for (const name of names) {
    assert.ok(fs.existsSync(path.join(__dirname, '..', '..', '.claude', 'commands', `${name}.md`)), `${name} is a runbook`);
    assert.equal(ladder.vendorOf(name), 'General', name);
  }
  // a runbook with no prefix that is not on the list is still a Microsoft one
  assert.equal(ladder.vendorOf('password-reset'), 'Microsoft');
});

// Batch 13, task 6. Wrong implementation this catches: the security lane's own runbooks left under Microsoft because
// they carry no vendor prefix, though each routes to whichever platform the ticket names (Entra, Okta, Google, cloud).
test('the seven security lane runbooks of batch 12 are General, and each is a real runbook', () => {
  const names = ['incident-triage', 'identity-compromise', 'leaked-key', 'phishing-bec', 'ransomware-first-hour', 'oauth-app-review', 'vuln-triage'];
  for (const name of names) {
    assert.ok(fs.existsSync(path.join(__dirname, '..', '..', '.claude', 'commands', `${name}.md`)), `${name} is a runbook`);
    assert.equal(ladder.vendorOf(name), 'General', name);
  }
  // a Microsoft security runbook with no prefix stays a Microsoft one
  assert.equal(ladder.vendorOf('security-alert-triage'), 'Microsoft');
});
