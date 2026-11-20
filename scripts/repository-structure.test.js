#!/usr/bin/env node

const assert = require('assert');
const fs = require('fs');
const path = require('path');
const { execFileSync, spawnSync } = require('child_process');
const { TextDecoder } = require('util');
const test = require('node:test');

const ROOT = path.resolve(__dirname, '..');
const decoder = new TextDecoder('utf-8', { fatal: true });

function workingTreeFiles() {
  return execFileSync('git', ['ls-files', '-co', '--exclude-standard', '-z'], { cwd: ROOT })
    .toString('utf8')
    .split('\0')
    .filter(Boolean);
}

function textFiles() {
  return workingTreeFiles();
}

test('all command files have valid description frontmatter', () => {
  const directory = path.join(ROOT, '.claude', 'commands');
  const files = fs.readdirSync(directory).filter(file => file.endsWith('.md')).sort();
  // batch 12: 108, plus the networking lane's five runbooks (dns-troubleshoot, tls-certificate, vpn-tunnel-down,
  // zero-trust-block, mtu-path-issue), the infrastructure and cloud lane's seven, the security lane's seven
  // (incident-triage, identity-compromise, leaked-key, phishing-bec, ransomware-first-hour, oauth-app-review, vuln-triage)
  // and the software engineering lane's six (debug-stack-trace, ci-failure, dependency-problem, code-review-checklist,
  // safe-script, git-recovery)
  assert.strictEqual(files.length, 133);

  const failures = [];
  for (const file of files) {
    const content = fs.readFileSync(path.join(directory, file), 'utf8');
    const match = content.match(/^---\n([\s\S]*?)\n---/);
    if (!match || !/^description:\s*\S.+$/m.test(match[1])) failures.push(file);
  }
  assert.deepStrictEqual(failures, [], `Invalid command frontmatter: ${failures.join(', ')}`);
});

test('the bundled Claude plugin uses the canonical manifest and resolvable command paths', () => {
  const pluginRoot = path.join(ROOT, '.claude', 'plugins', 'enterprise-it-ops');
  const manifestPath = path.join(pluginRoot, '.claude-plugin', 'plugin.json');
  const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));

  assert.strictEqual(manifest.name, 'enterprise-it-ops');
  assert.strictEqual(manifest.displayName, 'Enterprise IT Operations');
  assert.ok(Array.isArray(manifest.commands) && manifest.commands.length > 0);
  for (const commandPath of manifest.commands) {
    assert.match(commandPath, /^\.\//, 'plugin component paths must be relative to the plugin root');
    const absolute = path.resolve(pluginRoot, commandPath);
    assert.strictEqual(fs.existsSync(absolute), true, `missing plugin command: ${commandPath}`);
    assert.match(fs.readFileSync(absolute, 'utf8'), /^---\n[\s\S]*?^description:\s*\S.+$[\s\S]*?^---$/m);
  }
});

test('fresh release staging includes the public password-reset runbook without weakening credential ignores', () => {
  const ignored = file => spawnSync(
    'git',
    ['check-ignore', '--quiet', '--no-index', '--', file],
    { cwd: ROOT, encoding: 'utf8' }
  );
  const publicRunbook = ignored('.claude/commands/password-reset.md');
  const unrelatedPasswordArtifact = ignored('local-password-notes.txt');

  assert.strictEqual(publicRunbook.error, undefined);
  assert.strictEqual(publicRunbook.status, 1, 'the canonical public runbook must not be ignored');
  assert.strictEqual(unrelatedPasswordArtifact.error, undefined);
  assert.strictEqual(unrelatedPasswordArtifact.status, 0, 'unrelated password-named artifacts must stay ignored');
});

test('fresh release staging includes the public Google password-reset runbook (G1) without weakening credential ignores', () => {
  const ignored = file => spawnSync(
    'git',
    ['check-ignore', '--quiet', '--no-index', '--', file],
    { cwd: ROOT, encoding: 'utf8' }
  );
  const googleRunbook = ignored('.claude/commands/gws-password-reset.md');
  const nearMiss = ignored('.claude/commands/gws-password-reset-notes.md');

  assert.strictEqual(googleRunbook.error, undefined);
  assert.strictEqual(googleRunbook.status, 1, 'the public Google password-reset runbook must not be ignored');
  assert.strictEqual(nearMiss.error, undefined);
  assert.strictEqual(nearMiss.status, 0, 'other password-named files beside it must stay ignored');
});

test('working-tree JSON parses and every tracked or non-ignored file is strict UTF-8 text', () => {
  const encodingFailures = [];
  const jsonFailures = [];
  for (const file of textFiles()) {
    const absolute = path.join(ROOT, file);
    const bytes = fs.readFileSync(absolute);
    try {
      decoder.decode(bytes);
    } catch {
      encodingFailures.push(file);
      continue;
    }
    if (path.extname(file) === '.json') {
      try {
        JSON.parse(bytes.toString('utf8'));
      } catch {
        jsonFailures.push(file);
      }
    }
  }
  assert.deepStrictEqual(encodingFailures, [], `Invalid UTF-8: ${encodingFailures.join(', ')}`);
  assert.deepStrictEqual(jsonFailures, [], `Invalid JSON: ${jsonFailures.join(', ')}`);
});

test('Markdown fences are balanced', () => {
  const failures = [];
  for (const file of workingTreeFiles().filter(file => file.endsWith('.md'))) {
    const content = fs.readFileSync(path.join(ROOT, file), 'utf8');
    const fences = content.split(/\r?\n/).filter(line => /^\s*```/.test(line)).length;
    if (fences % 2 !== 0) failures.push(file);
  }
  assert.deepStrictEqual(failures, [], `Unbalanced Markdown fences: ${failures.join(', ')}`);
});

test('working-tree text files end with a newline and have no UTF-8 BOM', () => {
  const missingNewline = [];
  const bom = [];
  for (const file of textFiles()) {
    const bytes = fs.readFileSync(path.join(ROOT, file));
    if (bytes.length > 0 && bytes[bytes.length - 1] !== 0x0a) missingNewline.push(file);
    if (bytes.length >= 3 && bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf) bom.push(file);
  }
  assert.deepStrictEqual(missingNewline, [], `Missing EOF newline: ${missingNewline.join(', ')}`);
  assert.deepStrictEqual(bom, [], `UTF-8 BOM found: ${bom.join(', ')}`);
});

test('legacy parallel tenant and operator placeholders are absent', () => {
  const failures = [];
  const legacyToken = /\[YOUR_[A-Z0-9_*]+\]|\[[A-Za-z0-9._%+-]+@YOUR_[A-Z0-9_]+\]/g;
  for (const file of textFiles()) {
    const content = fs.readFileSync(path.join(ROOT, file), 'utf8');
    const matches = content.match(legacyToken);
    if (matches) failures.push(`${file}: ${matches.join(', ')}`);
  }
  assert.deepStrictEqual(failures, [], `Legacy parallel placeholders found: ${failures.join('; ')}`);
});

test('every [@Aegion_*] org token used in a tracked file is defined in the placeholder dictionary', () => {
  // Dictionary validation rule 1, made deterministic: an org token that is used
  // but not defined is drift (a reader cannot tell what value it stands for).
  const dictionary = fs.readFileSync(path.join(ROOT, 'modules', 'security', 'placeholder-dictionary.md'), 'utf8');
  const defined = new Set(dictionary.match(/\[@Aegion(?:_[A-Z0-9_]+)?\]/g) || []);
  const undefinedUses = [];
  for (const file of textFiles()) {
    const content = fs.readFileSync(path.join(ROOT, file), 'utf8');
    for (const token of new Set(content.match(/\[@Aegion(?:_[A-Z0-9_]+)?\]/g) || [])) {
      if (!defined.has(token)) undefinedUses.push(`${file}: ${token}`);
    }
  }
  assert.deepStrictEqual(undefinedUses, [], `Org tokens used but not defined in the dictionary:\n${undefinedUses.join('\n')}`);
});

// Batch 12d, task 5. Wrong implementations this catches: a networking placeholder used in a runbook and missing from
// the dictionary; a token listed without its backticks, which the dev-case test (cases.test.js) does not find.
test('the six networking placeholders the lane runbooks use are in the placeholder dictionary', () => {
  const dictionary = fs.readFileSync(path.join(ROOT, 'modules', 'security', 'placeholder-dictionary.md'), 'utf8');
  for (const token of ['[SITE_A]', '[SITE_B]', '[SITE_B_HOST]', '[SITE_B_GATEWAY]', '[SWITCH_NAME]', '[VLAN_ID]']) {
    assert.ok(dictionary.includes(`\`${token}\``), `${token} is a dictionary placeholder`);
  }
});

// Batch 12d, task 2. Wrong implementations this catches: a later trim of CLAUDE.md (it sits at its byte limit) that
// drops the rule; the rule kept in one of the two files only; a rule that names the repository and not what it forbids.
test("the toolbox rule is in CLAUDE.md and in the answer format: this repository is never the asker's environment", () => {
  for (const file of ['CLAUDE.md', path.join('docs', 'aegis', 'answer-format.md')]) {
    const text = fs.readFileSync(path.join(ROOT, file), 'utf8');
    assert.match(text, /This repository is Aegis's toolbox, never the asker's environment/, file);
    assert.match(text, /files, paths, branches or commits/, file);
    assert.match(text, /what (?:you|it would) need from (?:them|the asker)/, file);
  }
});

// Batch 12d, task 3. Wrong implementations this catches: the closing section and the slot-built card written in the
// answer format only, so a session that never opens that file does not know them; a different heading in the two files.
test('CLAUDE.md names the closing section of Engineer and Incident answers and the slot-built Fix card', () => {
  const claude = fs.readFileSync(path.join(ROOT, 'CLAUDE.md'), 'utf8');
  const format = fs.readFileSync(path.join(ROOT, 'docs', 'aegis', 'answer-format.md'), 'utf8');
  for (const text of [claude, format]) assert.match(text, /`## Human-run and read-back`/);
  assert.match(claude, /Mode: Incident answer`[^.]*close: `## Human-run and read-back`\)/, 'the Incident answer names its close');
  assert.match(claude, /Mode: Engineer answer`[^.]*same close\)/, 'the Engineer answer has the same close');
  assert.match(claude, /six slots, at most 150 words/);
});

// Batch 13, task 6. Wrong implementations this catches: the table deleted instead of moved; CLAUDE.md left without the
// names of the default systems, so a session could not write the Assumed setup line without opening another file; no
// pointer to where the table went; the line that a customer profile replaces the block dropped with the table.
test('the default environment table lives in docs/aegis/operator-context.md, and CLAUDE.md still names the default systems and points there', () => {
  const claude = fs.readFileSync(path.join(ROOT, 'CLAUDE.md'), 'utf8');
  const context = fs.readFileSync(path.join(ROOT, 'docs', 'aegis', 'operator-context.md'), 'utf8');
  for (const row of ['| Licensing | Microsoft 365 Business Premium |', '| Sync interval | ~30 min default; force with `Start-ADSyncSyncCycle -PolicyType Delta` |', '| MFA | Microsoft Authenticator (primary) + SMS fallback |', '| Admin portals |']) {
    assert.ok(context.includes(row), `operator-context.md holds the row ${row}`);
    assert.ok(!claude.includes(row), `CLAUDE.md no longer holds the row ${row}`);
  }
  const block = claude.slice(claude.indexOf('## Default environment'), claude.indexOf('## Core Behavior Rules'));
  assert.match(block, /customer profile, when given, replaces this whole block/);
  for (const name of ['[@Aegion_DOMAIN]', 'Microsoft 365 Business Premium', 'Entra Connect', 'Intune', 'Microsoft Authenticator', 'SMS fallback', 'Meraki', 'Jira Service Management']) {
    assert.ok(block.includes(name), `CLAUDE.md still names ${name}`);
  }
  assert.match(block, /`docs\/aegis\/operator-context\.md`/);
});

// Batch 13, task 6. Wrong implementation this catches: a long dash left in, or put back into, the two files every
// session's rules come from (the repository's rule is none anywhere; these two still held twelve).
test('CLAUDE.md and the placeholder dictionary hold no long dash', () => {
  for (const file of ['CLAUDE.md', path.join('modules', 'security', 'placeholder-dictionary.md')]) {
    const lines = fs.readFileSync(path.join(ROOT, file), 'utf8').split('\n').map((l, i) => [i + 1, l]).filter(([, l]) => l.includes('\u2014'));
    assert.deepEqual(lines.map(([n]) => n), [], `${file}: lines with a long dash`);
  }
});

// Batch 13, tasks 3 and 4. Wrong implementations this catches: the lookup rules written in the answer format only, so a
// session that never opens that file makes no lookup (the lanes builder saw two-turn sessions do exactly that); CLAUDE.md
// still telling an Ask first answer to carry the Assumed setup line, against section 7 and the desk's own row.
test('CLAUDE.md carries the lookup rule in one sentence and leaves the Assumed setup line off Ask first', () => {
  const claude = fs.readFileSync(path.join(ROOT, 'CLAUDE.md'), 'utf8');
  const format = fs.readFileSync(path.join(ROOT, 'docs', 'aegis', 'answer-format.md'), 'utf8');
  assert.match(claude, /Look it up first: a public host, URL or certificate in the ticket[^;]*gets its lookup, and a vendor's behaviour its docs-list page, before answering/);
  assert.match(claude, /report a refused or failed lookup as such \(answer-format section 10\)/);
  assert.match(format, /^## 10\. Looking things up before answering/m);
  assert.match(format, /\*\*Rule 1: probe the public name the ticket gives, before answering\.\*\*/);
  assert.match(format, /\*\*Rule 2: fetch the vendor's page when the answer rests on how a product behaves\.\*\*/);
  assert.match(format, /at most 5 different typed hosts/, 'rule 1 names the typed host limit of the tool server');
  assert.match(claude, /No setup given, no system named and not Ask first:/);
});

// Code review 1 of batch 13, finding 3. Wrong implementation this catches: the lookup sentence in CLAUDE.md without the
// exception the answer format gives, so a session that reads only CLAUDE.md connects to a host a phishing ticket pasted.
test('the lookup sentence in CLAUDE.md keeps the suspect-host exception of answer-format section 10', () => {
  const claude = fs.readFileSync(path.join(ROOT, 'CLAUDE.md'), 'utf8');
  const format = fs.readFileSync(path.join(ROOT, 'docs', 'aegis', 'answer-format.md'), 'utf8');
  assert.match(claude, /Look it up first:[^\n]*never a web or certificate lookup of a host the ticket gives as suspect/);
  assert.match(format, /A host the ticket gives as suspect[^\n]*gets no web or certificate lookup/);
});

test('CLAUDE.md stays within the 40k-char limit its banner pins (chars, LF-normalized)', () => {
  const content = fs.readFileSync(path.join(ROOT, 'CLAUDE.md'), 'utf8').replace(/\r\n/g, '\n');
  assert.ok(content.length <= 40000, `CLAUDE.md is ${content.length} chars; Claude Code truncates the tail past 40,000`);
});

test('CLAUDE.md stays under 20,000 bytes so every session loads it whole (batch 1, A5b)', () => {
  const bytes = fs.statSync(path.join(ROOT, 'CLAUDE.md')).size;
  assert.ok(bytes < 20000, `CLAUDE.md is ${bytes} bytes; move product rules, capability descriptions and procedures to the documents it points to`);
});

test('the Extended Confirmation Gate quotes the SR-2 list exactly as the security doctrine states it', () => {
  // CLAUDE.md says the list is quoted "verbatim"; PR #3's trim had paraphrased one item.
  const squash = (text) => text.replace(/\s+/g, ' ').trim();
  const doctrine = fs.readFileSync(path.join(ROOT, 'modules', 'security', 'security-doctrine.md'), 'utf8');
  const workflow = fs.readFileSync(path.join(ROOT, 'CLAUDE.md'), 'utf8');
  const source = squash(doctrine).match(/requires an explicit "yes, proceed" from the operator before execution: (.+?)\. Casual instructions/);
  const quoted = squash(workflow).match(/\(its list, verbatim there: (.+?)\)\. On top of SR-2/);
  assert.ok(source, 'SR-2 list not found in modules/security/security-doctrine.md');
  assert.ok(quoted, 'the quoted SR-2 list not found in CLAUDE.md');
  assert.equal(quoted[1], source[1]);
});

test('CLAUDE.md keeps the always-on script gates every turn needs (review round 1 of batch 1)', () => {
  const claude = fs.readFileSync(path.join(ROOT, 'CLAUDE.md'), 'utf8');
  assert.match(claude, /^### Script Safety Auto-Scan$/m, 'the auto-scan rule must load with every session');
  assert.match(claude, /^### Extended Confirmation Gate$/m, 'the extended gate must load with every session');
  assert.match(claude, /running any script in `scripts\/` against a production server or AD/, 'the two gate items beyond SR-2 must stay');
  assert.match(claude, /error recovery \(one retry, then the BLOCKED report; SR-5\)/, 'the pointer to the moved error-recovery protocol must stay');
});
