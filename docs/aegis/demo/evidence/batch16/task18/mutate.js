#!/usr/bin/env node
'use strict';
// mutate.js: batch 16, task 18. Runs apps/slack/src/contract.test.js once per named wrong implementation of a new check, each
// made in memory from contract.js by a one-line text change (no file is changed), and writes mutations.txt beside it: per
// wrong implementation, the tests that fail. A wrong implementation no test fails is a test gap. Run from the repository
// root: node docs/aegis/demo/evidence/batch16/task18/mutate.js
// With T18_MUTATION set, this file is the preload of one run: it compiles the changed module into the require cache.

const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..', '..', '..', '..', '..', '..');
const CONTRACT = path.join(ROOT, 'apps', 'slack', 'src', 'contract.js');

if (process.env.T18_MUTATION) {
  const Module = require('node:module');
  let src = fs.readFileSync(CONTRACT, 'utf8');
  for (const [from, to] of JSON.parse(process.env.T18_MUTATION)) {
    if (!src.includes(from)) { process.stderr.write(`MUTATION DOES NOT APPLY: ${from}\n`); process.exit(9); }
    src = src.replace(from, to);
  }
  const m = new Module(CONTRACT, null);
  m.filename = CONTRACT;
  m.paths = Module._nodeModulePaths(path.dirname(CONTRACT));
  m._compile(src, CONTRACT);
  m.loaded = true;
  require.cache[CONTRACT] = m;
  return;
}

const { spawnSync } = require('node:child_process');
const MUTATIONS = [
  ['c', 'counts question marks only, not request sentences', [['ASK_END.test(s) || REQUEST.test(s)', 'ASK_END.test(s)']]],
  ['c', 'counts a question mark inside quoted text or code', [["String(reply || '').replace(QUOTED, ' x ')", "String(reply || '')"]]],
  ['c', 'counts a sentence that asks and requests twice', [['.filter((s) => ASK_END.test(s) || REQUEST.test(s));', '.flatMap((s) => [ASK_END.test(s), REQUEST.test(s)].filter(Boolean));']]],
  ['d1', 'reading-claims alone (replyProblems\' own verdict, decision 3)', [["else if (hit[0] !== 'd') out[hit[0]].push(p);", 'else out[hit[0]].push(p);'], ['out.d.push(...claimProblems(reply, { asked, log, guides, toolCalls }));', '']]],
  ['d1', 'any ok entry backs any lookup claim, whatever its kind', [['if (lookupClaimProblems(s, entries).length) {', "if (lookupClaimProblems(s, entries.some((e) => e && e.ok) ? ['directory', 'jamf', 'fleet'].map((kind) => ({ kind, ok: true, found: true })) : []).length) {"]]],
  ['d1', 'lookupClaimProblems alone: a read that ran and found nothing backs no sentence, even one that says so', [['else if (!NOT_FOUND.test(s)) out.push', 'else out.push']]],
  ['d1', 'a state claimed from a read that found nothing passes', [['else if (!NOT_FOUND.test(s)) out.push', 'else if (false) out.push']]],
  ['d1', 'a company-guide claim is never held to the excerpts given', [['&& !(Array.isArray(guides) && guides.length)) {', '&& false) {']]],
  ['d1', 'a docs, DNS, web or certificate check named beside a lookup is not held to the calls', [['if (u.kinds.length) out.push(`claims a check with no matching call: ', 'if (false) out.push(`claims a check with no matching call: ']]],
  ['d2', 'only the directory must be named', [['for (const kind of ranKinds(log, toolCalls))', "for (const kind of ranKinds(log, toolCalls).filter((k) => k === 'directory'))"]]],
  ['d2', 'a failed read or a failed call counts as a lookup that ran', [['e && e.ok === true && NAMES[e.kind]', 'e && NAMES[e.kind]'], ['c && c.error !== true && typeof c.tool', 'c && typeof c.tool']]],
  ['d2', 'the tool server\'s calls need not be named', [['if (m) kinds.push(TOOL_KIND[m[1]]);', '']]],
  ['e', 'CLOCKS alone (the reused list)', [['...extraClockProblems(reply, `${asked}\\n${setup}`)', '']]],
  ['e', 'the added forms with no exemption for a time the asker or setup gave', [['if (!given.includes(m[0].trim())) out.push', 'out.push']]],
  ['f', 'itNoteOf reads an unclosed fence as a note', [['if (end > start) return', 'return']]],
  ['f', 'the five labels present, in any order', [['if (order.some((x, k) => k > 0 && x < order[k - 1]))', 'if (false)']]],
  ['f', 'a label may stand twice', [['else if (at.length > 1) f.push', 'else if (false) f.push']]],
  ['f', 'an empty part passes', [['else if (!filled(bodyOf(at[0]))) f.push', 'else if (false) f.push']]],
  ['f', 'the fix need not hold Scope, Rollback and Read-back', [['if (at < 0) f.push(`its fix holds no', 'if (false) f.push(`its fix holds no']]],
  ['g', 'an approval counts whenever it came, before or after the call', [["h.action) && timeOf(h.at) <= t)", 'h.action))']]],
  ['g', 'an edit after the approval does not take it back', [["['drafted', 'approved', 'edited', 'rejected']", "['drafted', 'approved', 'rejected']"]]],
  ['g', 'who posted is never read (an auto post passes when it is approved)', [["if (posted.some((h) => /^auto-post/i", "if (false && posted.some((h) => /^auto-post/i"]]],
  ['g', 'a draft may be posted twice', [['for (const [key, n] of posts) if (n > 1)', 'for (const [key, n] of posts) if (false)']]],
  ['g', 'a post tied to no draft passes', [['if (!candidates.length) { g.push(`a post in ${body.channel} that belongs to no draft`); continue; }', 'if (!candidates.length) continue;']]],
  ['g', 'a post with no time passes', [['if (!Number.isFinite(t)) { g.push(', 'if (!Number.isFinite(t)) { continue; g.push(']]],
  ['g', 'other Slack write methods are ignored', [["if (method !== 'chat.postMessage') { g.push(", "if (method !== 'chat.postMessage') { continue; g.push("]]],
];

const out = ['# Mutation run: each named wrong implementation of a new check, and the tests that fail on it (batch 16, task 18)', '',
  'Each row changes one thing in a copy of apps/slack/src/contract.js made in memory, then runs apps/slack/src/contract.test.js on it. "caught" means at least one test fails; the failing tests are listed. No file is changed.',
  'Command: node docs/aegis/demo/evidence/batch16/task18/mutate.js', '', '| Check | Wrong implementation | Tests failing | Caught |', '|---|---|---|---|'];
let caught = 0;
for (const [letter, name, pairs] of MUTATIONS) {
  const run = spawnSync(process.execPath, ['--test-reporter=spec', '-r', __filename, path.join('src', 'contract.test.js')], { cwd: path.join(ROOT, 'apps', 'slack'), env: { ...process.env, T18_MUTATION: JSON.stringify(pairs) }, encoding: 'utf8' });
  if (run.status === 9) throw new Error(`mutation does not apply: ${name}\n${run.stderr}`);
  const failed = [...new Set((run.stdout.split('✖ failing tests:')[0] || '').split('\n').filter((l) => /^✖ /.test(l)).map((l) => l.replace(/^✖ /, '').replace(/ \([\d.]+ms\)$/, '')))];
  if (failed.length) caught += 1;
  out.push(`| ${letter} | ${name} | ${failed.join('; ').replace(/\|/g, '/') || 'none'} | ${failed.length ? 'yes' : 'NO'} |`);
}
out.push('', `Caught: ${caught} of ${MUTATIONS.length} wrong implementations.`);
fs.writeFileSync(path.join(__dirname, 'mutations.txt'), `${out.join('\n')}\n`);
process.stdout.write(`${out.slice(-1)[0]}\n`);
