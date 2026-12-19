'use strict';
require('../../adapters/socket-tripwire.js');
// git-wall.test.js: a sealed session cannot read this repository's own .git (batch 12d, task 2).
//
// EXPECTED DECISION (written before the code)
// - .git is denied to every sealed session the way the case folder is: its contents (Read(//<repo>/.git/**)) and
//   the entry itself (Read(//<repo>/.git)), which in a linked worktree is a file that holds a local path.
// - In a linked worktree the git folder that file names, and the shared folder behind it, are denied too.
// - In a linked worktree the main checkout (the shared folder's parent) is denied every pattern the worktree is, as given
//   and as resolved; where the worktree sits inside a pattern's folder, each other entry of it instead (batch 13, wall r3).
// - And every linked worktree git lists in <main>/.git/worktrees/*/gitdir, wherever it sits, is denied whole, as given and
//   as resolved, but the session's own (wall r3).
// - Every entrypoint that starts a sealed session carries the rules: the judged runner's first turn and its
//   follow-up, ask-aegis and the chat (the desk builds its sessions with the same backends.sutArgs).
// What this proves: the rules are in the --settings of every sealed session. That the CLI refuses a read a deny
// rule names is shown only by a real session (docs/aegis/demo/evidence/full-run-1/, and the judged run of this batch).
// Run: node --test scripts/eval/judged/git-wall.test.js

const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');

const backends = require('./backends.js');
const { REPO_ROOT } = require('./paths.js');
const { askArgs } = require('../../ask-aegis.js');
const { chatArgs } = require('../../aegis-chat.js');

// the CLI's absolute rule form, as exam-wall.test.js writes it
const abs = (p) => `Read(//${p.split(path.sep).join('/').replace(/^\/+/, '').replace(/^([A-Za-z]):/, (m, d) => d.toLowerCase())})`;
const denyOf = (args) => JSON.parse(args[args.indexOf('--settings') + 1]).permissions.deny;
const GIT = path.join(REPO_ROOT, '.git');

// Wrong implementations this catches: only the folder's contents denied, so the .git file of a linked worktree
// (one line with a local path) stays readable; only the entry denied, so .git/HEAD and .git/logs stay readable.
test('the deny rules name .git itself and everything under it', () => {
  const rules = backends.readDenyRules();
  assert.ok(rules.includes(abs(GIT)), 'the entry itself');
  assert.ok(rules.includes(abs(path.join(GIT, '**'))), 'its contents');
});

// Wrong implementations this catches: the rule added to the judged first turn only; an entrypoint that builds its
// own settings and forgets the rule.
test('every sealed session carries the .git rules: first turn, follow-up, ask-aegis and the chat', () => {
  const sessions = {
    'judged first turn': backends.sutArgs({ prompt: 'P' }),
    'judged follow-up': backends.sutArgs({ prompt: 'F', resume: 'sess-1' }),
    'ask-aegis': askArgs('P', os.tmpdir(), '1'),
    chat: chatArgs(null, os.tmpdir()),
    'chat with no tool server': chatArgs(null, os.tmpdir(), null, null, { tools: false }),
  };
  for (const [name, args] of Object.entries(sessions)) {
    assert.ok(denyOf(args).includes(abs(GIT)), `${name}: .git`);
    assert.ok(denyOf(args).includes(abs(path.join(GIT, '**'))), `${name}: .git/**`);
  }
});

// Wrong implementations this catches: a worktree's .git file followed no further, so the real git folder (named by
// an absolute local path) stays readable; a missing or unreadable .git treated as an error that stops every session.
test('gitDirs: a checkout gives .git; a linked worktree adds the folder its .git file names and the shared one', (t) => {
  const root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'git-wall-')));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const main = path.join(root, 'main');
  const tree = path.join(root, 'tree');
  const linked = path.join(main, '.git', 'worktrees', 'tree');
  fs.mkdirSync(linked, { recursive: true });
  fs.mkdirSync(tree);
  assert.deepEqual(backends.gitDirs(main), [path.join(main, '.git')], 'a checkout: .git is a folder');
  assert.deepEqual(backends.gitDirs(tree), [path.join(tree, '.git')], 'no .git at all: the name is still denied');
  fs.writeFileSync(path.join(tree, '.git'), `gitdir: ${linked}\n`);
  assert.deepEqual(backends.gitDirs(tree), [path.join(tree, '.git'), linked], 'a linked worktree with no commondir file');
  fs.writeFileSync(path.join(linked, 'commondir'), '../..\n');
  assert.deepEqual(backends.gitDirs(tree), [path.join(tree, '.git'), linked, path.join(main, '.git')], 'the shared folder too');
  fs.writeFileSync(path.join(tree, '.git'), 'not a git file\n');
  assert.deepEqual(backends.gitDirs(tree), [path.join(tree, '.git')], 'a .git file that names nothing');
});

// Batch 13, wall r3: a session started from a linked worktree (the dev run's part 2 runs from .claude/worktrees/b13-runs).
// The main checkout, the parent of the shared git folder the worktree's commondir names, holds the same grading files,
// and the rules named them under the worktree alone. A worktree in the main checkout's .claude/worktrees sits inside that
// pattern's folder, where the rule would deny the session its own runbooks, so there each other entry is denied instead.
const pre = (p) => abs(p).slice(0, -1);
const globOf = (r) => r.slice('Read('.length, -1);
// node's matcher, unlike the CLI's, lets ** match no dot segment: the files checked this way have none under the **
const denies = (rules, file) => rules.some((r) => path.posix.matchesGlob(globOf(abs(file)), globOf(r)));
function mainCheckout(t) {
  const root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'git-wall-main-')));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const main = path.join(root, 'main');
  fs.mkdirSync(path.join(main, '.git', 'worktrees'), { recursive: true });
  // a linked worktree at `at`: its .git file names <gitRoot>/.git/worktrees/<name>, whose commondir says ../.. and whose
  // gitdir names the worktree's .git file, as git writes them
  const worktree = (at, name, gitRoot = main) => {
    const gitDir = path.join(gitRoot, '.git', 'worktrees', name);
    fs.mkdirSync(gitDir, { recursive: true });
    fs.writeFileSync(path.join(gitDir, 'commondir'), '../..\n');
    fs.writeFileSync(path.join(gitDir, 'gitdir'), `${path.join(at, '.git')}\n`);
    fs.mkdirSync(at, { recursive: true });
    fs.writeFileSync(path.join(at, '.git'), `gitdir: ${gitDir}\n`);
    return at;
  };
  return { root, main, worktree };
}

// Wrong implementations this catches: only dev-cases.jsonl added under the main checkout; the main checkout taken as the
// worktree's parent folder (.claude/worktrees) instead of the common git folder's parent; .claude/worktrees/** added under
// the main checkout as it stands, which denies this worktree's own runbooks; the other worktree left readable.
test('a linked worktree in the main checkout\'s .claude/worktrees: the main checkout\'s grading files and the other worktrees are denied, its own runbooks are not', (t) => {
  const { main, worktree } = mainCheckout(t);
  const x = worktree(path.join(main, '.claude', 'worktrees', 'x'), 'x');
  const y = worktree(path.join(main, '.claude', 'worktrees', 'y'), 'y');
  const rules = backends.readDenyRules(null, [], x);
  for (const p of ['scripts/eval/judged/dev-cases.jsonl', 'progress.md', 'docs/aegis/demo/**']) assert.ok(rules.includes(abs(path.join(main, p))), `the main checkout's ${p}`);
  // every pattern the worktree denies under itself is denied under the main checkout too, the agent worktrees folder apart
  const own = rules.filter((r) => r.startsWith(`${pre(x)}/`)).map((r) => r.slice(pre(x).length + 1, -1)).filter((p) => p !== '.git' && p !== '.git/**');
  assert.ok(own.includes('.claude/worktrees/**') && own.length >= 15, own.join(', '));
  for (const p of own.filter((q) => q !== '.claude/worktrees/**')) assert.ok(rules.includes(`${pre(main)}/${p})`), `the main checkout's ${p}`);
  // the other worktree whole, the entry and everything under it (its .git file with a local path included)
  assert.ok(rules.includes(abs(y)) && rules.includes(abs(path.join(y, '**'))), 'the other worktree');
  for (const f of [path.join(y, 'progress.md'), path.join(y, 'scripts', 'eval', 'judged', 'dev-cases.jsonl'), path.join(main, 'docs', 'aegis', 'demo', 'run', 'answer.md'), path.join(x, 'progress.md')]) assert.ok(denies(rules, f), f);
  for (const f of [path.join(x, 'CLAUDE.md'), path.join(x, 'docs', 'aegis', 'workflow.md'), path.join(x, 'knowledge', 'security', 'method.md'), path.join(x, 'scripts', 'ask-aegis.js')]) assert.ok(!denies(rules, f), `${f} stays readable`);
  assert.equal(new Set(rules).size, rules.length, 'each rule once');
});

// Wrong implementations this catches: the main checkout's rules in the given form only (or the resolved form only), when a
// link sits in the path the .git file names; the main checkout taken as the worktree's parent folder; a rule listed twice.
test('a linked worktree outside the main checkout: each pattern under the main checkout, as given and as resolved, the agent worktrees folder whole', (t) => {
  const { root, main, worktree } = mainCheckout(t);
  const alias = `${root}-link`;
  t.after(() => fs.rmSync(alias, { force: true }));
  let viaLink = true;
  try { fs.symlinkSync(root, alias); } catch (e) { if (e.code !== 'EPERM' && e.code !== 'EACCES') throw e; viaLink = false; } // Windows needs a privilege
  const given = viaLink ? path.join(alias, 'main') : main;
  const z = worktree(path.join(root, 'elsewhere', 'z'), 'z', given);
  const rules = backends.readDenyRules(null, [], z);
  for (const form of viaLink ? [given, main] : [main]) {
    for (const p of ['scripts/eval/judged/dev-cases.jsonl', 'progress.md', 'docs/aegis/demo/**', '.claude/worktrees/**']) assert.ok(rules.includes(abs(path.join(form, p))), `${form === given ? 'given' : 'resolved'}: ${p}`);
  }
  assert.ok(!rules.includes(abs(path.join(root, 'elsewhere', 'progress.md'))), 'not the worktree\'s parent folder');
  assert.equal(new Set(rules).size, rules.length, 'each rule once');
});

// Wrong implementations this catches: only the entries of <main>/.claude/worktrees denied, so a worktree git lists elsewhere
// keeps its case file and records readable; the listed worktree in its given form only, or its resolved form only; the
// session's own worktree denied whole because git lists it too.
test('every linked worktree git lists, outside <main>/.claude/worktrees too, is denied whole as given and as resolved, but the session\'s own', (t) => {
  const { root, main, worktree } = mainCheckout(t);
  const x = worktree(path.join(main, '.claude', 'worktrees', 'x'), 'x');
  const alias = `${root}-link`;
  t.after(() => fs.rmSync(alias, { force: true }));
  let viaLink = true;
  try { fs.symlinkSync(root, alias); } catch (e) { if (e.code !== 'EPERM' && e.code !== 'EACCES') throw e; viaLink = false; } // Windows needs a privilege
  const real = path.join(root, 'elsewhere', 'w');
  const given = viaLink ? path.join(alias, 'elsewhere', 'w') : real;
  worktree(given, 'w');
  const rules = backends.readDenyRules(null, [], x);
  for (const form of viaLink ? [given, real] : [real]) assert.ok(rules.includes(abs(form)) && rules.includes(abs(path.join(form, '**'))), `${form === given ? 'given' : 'resolved'}: the listed worktree`);
  assert.ok(denies(rules, path.join(real, 'scripts', 'eval', 'judged', 'dev-cases.jsonl')), 'its case file');
  assert.ok(!rules.includes(abs(x)) && !rules.includes(abs(path.join(x, '**'))), 'not the session\'s own worktree');
  assert.ok(!denies(rules, path.join(x, 'CLAUDE.md')), 'its runbooks stay readable');
  assert.equal(new Set(rules).size, rules.length, 'each rule once');
});

// Batch 16, breaker r1 W1 (latent until the main checkout holds config/demo-company/): a session started from a linked
// worktree passes its company folder, its results folder and its denied files (directory.json, devices.json, the config
// file) in the worktree's form only, and the main checkout holds the same paths. Wrong implementations this catches: the
// main checkout twin made for READ_DENIED alone (the code before this fix); the case folder twinned and the denied files or
// the results folder not; the twin under the main checkout's given form only, when a link sits in the path the .git file
// names; a twin rule that denies the session its own runbooks.
test('breaker r1 W1: a case folder, a results folder and a denied file inside a linked worktree are denied at the same place in the main checkout too, as given and as resolved', (t) => {
  const { main, worktree } = mainCheckout(t);
  const x = worktree(path.join(main, '.claude', 'worktrees', 'x'), 'x');
  const company = path.join(x, 'config', 'demo-company');
  const rules = backends.readDenyRules(null, [company], x);
  assert.ok(denies(rules, path.join(company, 'directory.json')), 'the worktree\'s own company folder');
  assert.ok(denies(rules, path.join(main, 'config', 'demo-company', 'directory.json')), 'the main checkout\'s company folder');
  assert.ok(!denies(rules, path.join(x, 'CLAUDE.md')), 'the worktree\'s runbooks stay readable');
  // a denied file outside every denied folder (the config file kept in the worktree), and a results folder in it
  const config = path.join(x, 'config', 'aegis-slack.json');
  const results = path.join(x, 'runs', 'r1');
  const all = backends.readDenyRules(results, [company], x, [config]);
  for (const f of [config, path.join(main, 'config', 'aegis-slack.json'), path.join(results, 'run.json'), path.join(main, 'runs', 'r1', 'run.json')]) assert.ok(denies(all, f), f);
  assert.ok(!denies(all, path.join(main, 'config', 'other.json')), 'the file is denied, not its folder');
  assert.ok(!denies(all, path.join(x, 'CLAUDE.md')), 'still readable');
  assert.equal(new Set(all).size, all.length, 'each rule once');
  // a worktree outside the main checkout whose .git file names the main checkout through a link: both forms of the twin
  const other = mainCheckout(t);
  const alias = `${other.root}-link`;
  t.after(() => fs.rmSync(alias, { force: true }));
  let viaLink = true;
  try { fs.symlinkSync(other.root, alias); } catch (e) { if (e.code !== 'EPERM' && e.code !== 'EACCES') throw e; viaLink = false; } // Windows needs a privilege
  const given = viaLink ? path.join(alias, 'main') : other.main;
  const z = other.worktree(path.join(other.root, 'elsewhere', 'z'), 'z', given);
  const zRules = backends.readDenyRules(null, [path.join(z, 'config', 'demo-company')], z, [path.join(z, 'config', 'aegis-slack.json')]);
  for (const form of viaLink ? [given, other.main] : [other.main]) {
    assert.ok(zRules.includes(abs(path.join(form, 'config', 'demo-company', '**'))), `${form === given ? 'given' : 'resolved'}: the company folder`);
    assert.ok(zRules.includes(abs(path.join(form, 'config', 'aegis-slack.json'))), `${form === given ? 'given' : 'resolved'}: the denied file`);
  }
});

// Batch 16, breaker r1 W3. Claude Code reads a Read(...) rule with gitignore-style matching, so a path pasted into one
// unescaped names another path ("acme [1]" gives a rule that matches "acme1"). The CLI's escape syntax cannot be checked
// from here, so the rule builder refuses such a path (decision: refuse, not escape). Wrong implementations this catches:
// the path pasted as it is (the code before this fix); a check that misses a character (braces and parentheses are read
// by the matcher too; a backslash left on a POSIX path escapes the next character); a check of the case folders only, so
// a results folder, a denied file or the repository's own path goes into a rule unchecked; a check that also refuses the
// rules' own globs or plain names with spaces and signs (then every session would refuse).
test('breaker r1 W3: a path holding a character the matcher or the rule syntax reads specially is refused by the rule builder, wherever it goes in', (t) => {
  const root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'git-wall-glob-')));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  // none of these needs to exist: the rules are built from the paths alone (Windows cannot name a file with * or ?)
  const chars = ['*', '?', '[', ']', '{', '}', '(', ')', ...(path.sep === '/' ? ['\\'] : [])];
  const refused = (fn, what) => assert.throws(fn, /deny rule cannot hold this path/, what);
  for (const ch of chars) {
    const p = path.join(root, `acme ${ch}1`);
    refused(() => backends.readDenyRules(null, [p]), `a case folder with ${ch}`);
    refused(() => backends.readDenyRules(p), `a results folder with ${ch}`);
    refused(() => backends.readDenyRules(null, [], REPO_ROOT, [path.join(p, 'directory.json')]), `a denied file with ${ch}`);
    refused(() => backends.readDenyRules(null, [], p), `a repository root with ${ch}`);
  }
  refused(() => backends.readDenyRules(null, [], REPO_ROOT, [path.join(root, 'a\u0007b.json')]), 'a control character');
  refused(() => backends.readDenyRules(null, [], REPO_ROOT, [path.join(root, 'people.json ')]), 'a space at the end');
  // the rules' own globs, and plain names with spaces, dots, dashes and other signs, still build
  const plain = path.join(root, 'acme 1', 'a.b-c_d@e+f,g');
  const rules = backends.readDenyRules(path.join(root, 'runs'), [plain], REPO_ROOT, [path.join(plain, 'people.json')]);
  for (const r of [abs(path.join(plain, '**')), abs(path.join(plain, 'people.json')), abs(path.join(root, 'runs', '**'))]) assert.ok(rules.includes(r), r);
  assert.ok(rules.some((r) => r.endsWith('/aegis-shape-*/**)')) && rules.some((r) => r.endsWith('/docs/aegis/**/evidence/**)')), 'the rules\' own globs');
});

// Batch 16, breaker r2 A5, then breaker r3 W3: the Mac opens a path under its NFC and its NFD spelling alike, and a rule
// names characters. A5 wrote each rule in both forms, but a name with two such letters opens under every mix of the two
// (one letter composed, the other not), and no list of rules names them all; so a path whose NFC and NFD forms differ gets
// no rule at all: readDenyRules refuses it, naming the path, as it refuses a glob character (breaker r1 W3). Wrong
// implementation this catches: a path refused only when it is not already NFC (p !== p.normalize('NFC')), so a name given
// in NFC, as most tools write it, still builds its two rules and the mixed spellings stay open.
test('breaker r3 W3 (was r2 A5): readDenyRules refuses a path whose letters have an NFC and an NFD spelling, naming it', (t) => {
  const root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'git-wall-form-')));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const nfc = path.join(root, 'r\u00e9sum\u00e9');
  const nfd = path.join(root, 're\u0301sume\u0301');
  const cases = {
    'a run folder in NFD': () => backends.readDenyRules(path.join(nfd, 'runs')),
    'a run folder in NFC': () => backends.readDenyRules(path.join(nfc, 'runs')),
    'a case folder in NFC': () => backends.readDenyRules(null, [path.join(nfc, 'company')]),
    'a denied file in NFD': () => backends.readDenyRules(null, [], REPO_ROOT, [path.join(nfd, 'directory.json')]),
    'a denied file in NFC': () => backends.readDenyRules(null, [], REPO_ROOT, [path.join(nfc, 'aegis-slack.json')]),
  };
  const notRefused = Object.entries(cases).filter(([, build]) => {
    try { build(); return true; } catch (e) { return !/a deny rule cannot hold this path \(its letters have more than one Unicode spelling.*r(e\u0301|\u00e9)sum/.test(e.message); }
  }).map(([name]) => name);
  assert.deepEqual(notRefused, [], 'each of these built its rules, or was refused for another reason');
  // still built: letters with one spelling only (no composed form), beside the ASCII control in the test above
  for (const one of ['Stra\u00dfe', '\u6587\u6863']) {
    const rules = backends.readDenyRules(null, [path.join(root, one)]);
    assert.ok(rules.includes(abs(path.join(root, one, '**'))), one);
  }
});

// Batch 16, breaker r2 B1: on a volume that ignores case, a company folder inside a linked worktree can be given with the
// main checkout's name in another case (".../MAIN/.claude/worktrees/x/..."); the twin check compared without folding case,
// so the main checkout's copy got no rule. Wrong implementation this catches: the part below the worktree taken from the
// folded paths, so the twin names "config/demo-company" in lower case and a read of "config/Demo-Company" is not denied.
test('breaker r2 B1: a company folder given in another letter case still gets its main checkout twin, in the spelling a read uses', (t) => {
  const { main, worktree } = mainCheckout(t);
  const x = worktree(path.join(main, '.claude', 'worktrees', 'x'), 'x');
  const company = path.join(x, 'config', 'Demo-Company');
  fs.mkdirSync(company, { recursive: true });
  const variant = company.replace(`${path.sep}main${path.sep}`, `${path.sep}MAIN${path.sep}`);
  if (!fs.existsSync(variant)) { t.skip('this volume keeps letter case apart: the variant is another folder'); return; }
  const rules = backends.readDenyRules(null, [variant], x, [path.join(variant, 'directory.json'), path.join(x, 'config', 'aegis-slack.json').replace(`${path.sep}main${path.sep}`, `${path.sep}MAIN${path.sep}`)]);
  for (const f of [path.join(main, 'config', 'Demo-Company', 'directory.json'), path.join(main, 'config', 'Demo-Company', 'devices.json'), path.join(main, 'config', 'aegis-slack.json')]) assert.ok(denies(rules, f), f);
  assert.ok(!denies(rules, path.join(x, 'CLAUDE.md')), 'the worktree\'s runbooks stay readable');
  assert.equal(new Set(rules).size, rules.length, 'each rule once');
});

// Batch 16, breaker r2 B2 (latent: every worktree of this repository sits in .claude/worktrees): a session started from
// the main checkout denied .claude/worktrees/** and no linked worktree git lists elsewhere, so one made outside kept its
// company folder and records readable. Wrong implementation this catches: the listed worktree denied as given only, when
// a link sits in the path its gitdir file names (its resolved form stays readable); every worktree inside the checkout
// skipped, so one at <main>/tools/z, outside every folder the list denies whole, stays readable.
test('breaker r2 B2: from the main checkout, a linked worktree git lists outside every folder already denied is denied whole, as given and as resolved', (t) => {
  const { root, main, worktree } = mainCheckout(t);
  const x = worktree(path.join(main, '.claude', 'worktrees', 'x'), 'x');
  const z = worktree(path.join(main, 'tools', 'z'), 'z');
  const alias = `${root}-link`;
  t.after(() => fs.rmSync(alias, { force: true }));
  let viaLink = true;
  try { fs.symlinkSync(root, alias); } catch (e) { if (e.code !== 'EPERM' && e.code !== 'EACCES') throw e; viaLink = false; } // Windows needs a privilege
  const real = path.join(root, 'elsewhere', 'y');
  const given = viaLink ? path.join(alias, 'elsewhere', 'y') : real;
  worktree(given, 'y');
  const rules = backends.readDenyRules(null, [], main);
  for (const form of viaLink ? [given, real] : [real]) assert.ok(rules.includes(abs(form)) && rules.includes(abs(path.join(form, '**'))), `${form === given ? 'given' : 'resolved'}: the listed worktree`);
  assert.ok(denies(rules, path.join(real, 'config', 'demo-company', 'directory.json')), 'its company folder');
  assert.ok(rules.includes(abs(z)) && rules.includes(abs(path.join(z, '**'))), 'a worktree inside the checkout but outside its denied folders');
  assert.ok(!rules.includes(abs(x)) && !rules.includes(abs(path.join(x, '**'))), 'a worktree in .claude/worktrees gets no rule of its own');
  assert.ok(denies(rules, path.join(x, 'progress.md')), 'it is denied by .claude/worktrees/**');
  assert.ok(!denies(rules, path.join(main, 'CLAUDE.md')), 'the main checkout\'s runbooks stay readable');
  assert.equal(new Set(rules).size, rules.length, 'each rule once');
});

// Batch 16, code review r2: holdsRepo, the skip that keeps the session's own worktree readable, compared with foldCase,
// which A5 made fold a dotless i into i, a pair the Mac's volume keeps apart; so a linked worktree at a dotless-i twin of
// the checkout counted as the session's own and got no rule, from a linked worktree and from the main checkout. A skip
// joins no more paths than the volume does, and still every path it joins: a session started from its worktree spelled in
// another letter case skips itself. Wrong implementation this catches: holdsRepo compared as spelled, without the
// volume's own joins (the session spelled in upper case then denies its own worktree whole).
test('code review r2: a linked worktree at a dotless-i twin of the checkout is denied whole; the session\'s own worktree spelled in another letter case is not', (t) => {
  const { root, main, worktree } = mainCheckout(t);
  const x = worktree(path.join(main, '.claude', 'worktrees', 'x'), 'x');
  const twin = path.join(root, 'maın');
  if (fs.existsSync(twin)) { t.skip('this volume joins a dotless i and i: the twin is the main checkout itself'); return; }
  worktree(twin, 'twin');
  for (const [from, label] of [[x, 'from the linked worktree'], [main, 'from the main checkout']]) {
    const rules = backends.readDenyRules(null, [], from);
    assert.ok(rules.includes(abs(twin)) && rules.includes(abs(path.join(twin, '**'))), `${label}: the twin worktree`);
    assert.ok(denies(rules, path.join(twin, 'progress.md')), `${label}: the twin's records`);
  }
  const upper = path.join(main, '.claude', 'worktrees', 'X');
  if (!fs.existsSync(upper)) { t.diagnostic('this volume keeps letter case apart: the upper-case spelling is another folder'); return; }
  const own = backends.readDenyRules(null, [], upper);
  for (const form of [x, upper]) assert.ok(!own.includes(abs(form)) && !own.includes(abs(path.join(form, '**'))), `the session's own worktree gets no rule (${path.basename(form)})`);
  assert.ok(!denies(own, path.join(x, 'CLAUDE.md')) && !denies(own, path.join(upper, 'CLAUDE.md')), 'its runbooks stay readable');
  assert.ok(own.includes(abs(twin)), 'the twin is still denied');
});

// Wrong implementation this catches: the main checkout's rules added for a plain checkout too, under its parent folder.
test('a plain checkout (.git a folder) gets rules for its own folder and no other', (t) => {
  const { root, main } = mainCheckout(t);
  const rules = backends.readDenyRules(null, [], main);
  assert.ok(rules.includes(abs(path.join(main, 'progress.md'))), 'its own records');
  assert.deepEqual(rules.filter((r) => r.startsWith(`${pre(root)}/`) && !r.startsWith(`${pre(main)}/`)), [], 'nothing outside it');
});

// Security review of batch 12d, a gap older than the batch. Wrong implementation this catches: the deny list written
// for the checkout alone, while agent worktrees under .claude/worktrees are whole copies of it: each holds the case
// file, progress.md, checks.md, the demo's expected answers and a .git file with a local path, and none was denied.
test('the agent worktrees inside the repository are denied whole, to every sealed session', () => {
  const rule = abs(path.join(REPO_ROOT, '.claude', 'worktrees', '**'));
  assert.ok(backends.readDenyRules().includes(rule), 'in the pinned rules');
  for (const args of [backends.sutArgs({ prompt: 'P' }), backends.sutArgs({ prompt: 'F', resume: 'sess-1' }), askArgs('P', os.tmpdir(), '1'), chatArgs(null, os.tmpdir())]) {
    assert.ok(denyOf(args).includes(rule));
  }
});

// The judged run of batch 12d (SWE10): the read of .git was refused, and the answer still named this repository's
// branch as the asker's. Claude Code itself gives a session a git status snapshot when it starts: the current branch,
// the main branch, the status and the recent commits (code.claude.com/docs/en/settings-reference, includeGitInstructions).
// Wrong implementations this catches: .git denied to the session's tools while the CLI hands the same facts to the
// model; the setting turned off for one entrypoint only; the environment variable left to the caller's own value.
test('no sealed session gets the git status snapshot: the setting is off in every session and in the environment', () => {
  const settingsOf = (args) => JSON.parse(args[args.indexOf('--settings') + 1]);
  const sessions = {
    'judged first turn': backends.sutArgs({ prompt: 'P' }),
    'judged follow-up': backends.sutArgs({ prompt: 'F', resume: 'sess-1' }),
    'ask-aegis': askArgs('P', os.tmpdir(), '1'),
    chat: chatArgs(null, os.tmpdir()),
    judge: backends.judgeArgs({ prompt: 'J' }),
  };
  for (const [name, args] of Object.entries(sessions)) assert.equal(settingsOf(args).includeGitInstructions, false, name);
  assert.equal(backends.scrubEnv({ PATH: '/usr/bin' }, new Set()).CLAUDE_CODE_DISABLE_GIT_INSTRUCTIONS, '1');
  assert.equal(backends.scrubEnv({ PATH: '/usr/bin', CLAUDE_CODE_DISABLE_GIT_INSTRUCTIONS: '0' }, new Set()).CLAUDE_CODE_DISABLE_GIT_INSTRUCTIONS, '1', 'the caller\'s own value does not turn it back on');
});

// A real sealed session's Grep from the repository root found docs/aegis/batch12/lanes/infrastructure-dev-cases.jsonl:
// the four lane case files of batch 12 (58 cases with their expected decisions) sit in a folder no rule named. Wrong
// implementations this catches: the case file denied at scripts/eval/judged alone; a later copy of a case file tracked
// anywhere else in the repository with no rule over it.
test('every tracked case file is under a deny rule, the lane case files of batch 12 included', () => {
  const { execFileSync } = require('node:child_process');
  const rules = backends.readDenyRules().map((r) => r.slice('Read(//'.length, -1));
  // the file's path in the rules' own form (abs), so a Windows drive letter reads as the rules write it: the first
  // form of this test compared "D:/..." with the rules' "d/..." and failed on the Windows runner alone
  const covered = (file) => {
    const full = abs(path.join(REPO_ROOT, ...file.split('/'))).slice('Read(//'.length, -1);
    return rules.some((r) => r === full || (r.endsWith('/**') && !r.slice(0, -3).includes('*') && full.startsWith(`${r.slice(0, -3)}/`)));
  };
  const tracked = execFileSync('git', ['ls-files'], { cwd: REPO_ROOT, encoding: 'utf8' }).split('\n').filter((f) => /dev-cases[^/]*\.jsonl$/.test(f));
  assert.ok(tracked.length >= 5, `the case files are tracked (${tracked.length})`);
  assert.deepEqual(tracked.filter((f) => !covered(f)), [], 'case files no deny rule covers');
  assert.ok(covered('docs/aegis/batch12/lanes/security-notes.md'), 'the lane notes beside them, which describe the cases');
});

// Batch 16, breaker r4 F1: the Mac opens a path under /private/tmp, /private/var or /private/etc by /tmp, /var or /etc too
// (links), a short form by its long form, and every path under /Volumes/<boot volume>, a link to /. readDenyRules named
// each folder and file only as given and as resolved, so in customer A's turn customer B's guide page, directory file, a
// thread record, B's image, the config file and the repository's own denied files opened under those spellings. Wrong
// implementations this catches: the boot volume found by its name ("Macintosh HD"), which leaves a link to / named
// otherwise open; every /Volumes entry denied, which refuses an honest page on another volume; the swap made one way only,
// long to short as shapeDirForms does, which leaves a repository given in its short spelling open by its long one; the
// links shapeDirForms lists (/tmp and /var) without /etc.
test('breaker r4 F1: every path a deny rule names is denied under its /tmp, /var and /etc spelling too, and under the boot volume\'s /Volumes link; another volume stays readable', { skip: process.platform === 'darwin' ? false : 'macOS links only (/tmp, /var, /etc and /Volumes)' }, (t) => {
  // under /private/tmp, whatever TMPDIR says, so each file has a long and a short spelling
  const root = fs.mkdtempSync(path.join(fs.realpathSync('/tmp'), 'git-wall-r4-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const short = (p) => p.replace(/^\/private(?=\/(?:tmp|var|etc)\/)/, '');
  const write = (f, text) => { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, text); return f; };
  // company B as session.js hands it over: its folder, guides, files, a thread record, its images; customer C given field by
  // field, its directory file in a folder no rule denies whole
  const co = path.join(root, 'company-b');
  const page = write(path.join(co, 'guides', 'vpn.md'), 'invented page of company-b');
  const directory = write(path.join(co, 'directory.json'), '{"invented":"b"}');
  const devices = write(path.join(co, 'devices.json'), '{"invented":"b devices"}');
  const people = write(path.join(root, 'people', 'cust-c.json'), '{"invented":"c"}');
  const state = path.join(root, 'state');
  const thread = write(path.join(state, 'threads', 'T0BBBB2-C0HELPB-1.2.json'), '{"invented":"thread"}');
  const image = write(path.join(root, 'att', 'company-b', 'turn-x', '1-screen.png'), 'invented image');
  const config = write(path.join(root, 'config.json'), '{"invented":"config"}');
  // a simulated repository given in its short spelling, as REPO_ROOT is for a checkout under /tmp
  const repo = path.join(root, 'repo');
  const progress = write(path.join(repo, 'progress.md'), 'invented progress');
  const cases = write(path.join(repo, 'scripts', 'eval', 'judged', 'dev-cases.jsonl'), '{"invented":"case"}');
  const runbook = write(path.join(repo, 'docs', 'aegis', 'workflow.md'), 'invented runbook');
  // a simulated /Volumes: a link to / named otherwise than any Mac's boot volume, and another volume, a real folder
  const vols = path.join(root, 'Volumes');
  fs.mkdirSync(vols);
  fs.symlinkSync('/', path.join(vols, 'Boot Disk'));
  const other = write(path.join(vols, 'Data Drive', 'guides', 'vpn.md'), 'an honest page on another volume');
  const rules = backends.readDenyRules(state, [state, path.join(co, 'guides'), co, path.join(root, 'att', 'company-b')], short(repo), [directory, devices, people, config], vols);
  // each rule read as a glob in the CLI's absolute form, as the CLI reads it
  const denied = (f) => rules.some((r) => path.posix.matchesGlob(`//${f.replace(/^\/+/, '')}`, r.slice('Read('.length, -1)));
  const open = [];
  for (const f of [page, directory, devices, people, thread, image, config, progress, cases]) {
    for (const [kind, spelled] of Object.entries({ long: f, short: short(f), 'boot volume': path.join(vols, 'Boot Disk') + f })) {
      assert.equal(fs.readFileSync(spelled, 'utf8'), fs.readFileSync(f, 'utf8'), `the ${kind} spelling opens ${f}`);
      if (!denied(spelled)) open.push(`${kind}: ${path.relative(root, f)}`);
    }
  }
  // a file given under /private/etc gets its /etc rule too (none is made: the rule is read, not a file)
  const etc = '/private/etc/aegis-invented-r4/directory.json';
  if (!backends.readDenyRules(null, [], REPO_ROOT, [etc], vols).includes(abs(short(etc)))) open.push('short: /etc spelling of a file given under /private/etc');
  // this Mac's own boot volume, found by its real path: what the default rules deny is denied under it (never the link whole:
  // the next test)
  const entries = fs.readdirSync('/Volumes').map((n) => path.join('/Volumes', n));
  const isBoot = (v) => { try { return fs.realpathSync(v) === '/'; } catch { return false; } };
  const defaults = backends.readDenyRules();
  const deniedByDefault = (f) => defaults.some((r) => path.posix.matchesGlob(`//${f.replace(/^\/+/, '')}`, r.slice('Read('.length, -1)));
  for (const v of entries.filter(isBoot)) for (const f of ['progress.md', 'scripts/eval/judged/dev-cases.jsonl', '.git/HEAD'].map((p) => path.join(REPO_ROOT, p))) if (!deniedByDefault(path.join(v, f))) open.push(`boot volume: ${path.join(v, f)}`);
  assert.deepEqual(open, [], 'readable under another spelling');
  // still readable: the repository's runbook by both its spellings, a page on another volume, this Mac's other volumes
  for (const f of [runbook, short(runbook), other]) assert.ok(!denied(f), `${f} stays readable`);
  for (const v of entries.filter((e) => !isBoot(e))) assert.ok(!defaults.some((r) => r === abs(v) || r.startsWith(`${abs(v).slice(0, -1)}/`)), `${v} stays readable`);
});

// Batch 16, found by a real session (2026-12-18): r4 F1 denied the boot volume's link whole. The CLI resolves a rule's folder
// before it hands it to Grep and Glob, so Read(//Volumes/Macintosh HD/**), a link to /, read as a rule on / and every search a
// sealed session made found nothing, in the repository too. Wrong implementations this catches: that rule; any rule whose
// folder, with its links followed, holds what a session must read.
test('no deny rule, with the links of its folder followed, holds the knowledge, the runbooks or the docs a session searches', (t) => {
  const root = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), 'git-wall-blind-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const vols = path.join(root, 'Volumes');
  fs.mkdirSync(vols);
  fs.symlinkSync('/', path.join(vols, 'Boot Disk'));
  const needed = ['knowledge', '.claude/commands', 'docs/aegis/answer-format.md', 'CLAUDE.md'].map((p) => fs.realpathSync(path.join(REPO_ROOT, p)));
  const blind = [];
  for (const rules of [backends.readDenyRules(), backends.readDenyRules(path.join(root, 'run'), [], REPO_ROOT, [], vols)]) {
    for (const rule of rules) {
      const at = rule.slice('Read(/'.length, -1).replace(/\/\*\*$/, '');
      if (at.includes('*')) continue; // a pattern inside a folder, not the folder whole
      const folder = at || '/';
      let real;
      try { real = fs.realpathSync(folder); } catch { continue; } // it opens nothing
      if (needed.some((n) => n === real || n.startsWith(real === '/' ? '/' : `${real}/`))) blind.push(rule);
    }
  }
  assert.deepEqual(blind, []);
});

// a simulated volumes folder with one link to / under each name
const mac = { skip: process.platform === 'darwin' ? false : 'the boot volume\'s link is the Mac\'s' };
function bootVolumes(t, names) {
  const vols = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'git-wall-vols-')));
  t.after(() => fs.rmSync(vols, { recursive: true, force: true }));
  for (const n of names) fs.symlinkSync('/', path.join(vols, n));
  return vols;
}

// Batch 16, fix round 1 (breaker W2, W3). Wrong implementation this catches: the link's path put into each rule unchecked, so
// "Mac [1]" gives rules that name "Mac 1", and a name of two accented letters rules for two of the spellings the Mac opens.
test('breaker fr1 W2, W3: a boot volume whose name no deny rule can hold is refused by the rule builder, as any other path is', mac, (t) => {
  for (const [name, words] of [['Mac [1]', /deny rule cannot hold this path \(it has \*/], ['\u00e9\u00e9', /deny rule cannot hold this path \(its letters have more than one Unicode spelling/]]) {
    assert.throws(() => backends.readDenyRules(null, [], REPO_ROOT, [], bootVolumes(t, [name])), words, name);
  }
});

// Batch 16, fix round 1 (breaker W6). Wrong implementations this catches: the list copied as it stands for each link, the
// copies made for the link before included, so it doubles with each (and with it every session's argument list); the first
// link only.
test('breaker fr1 W6: each entry of the volumes folder that opens / adds one copy of the rules', mac, (t) => {
  const count = (...names) => backends.readDenyRules(null, [], REPO_ROOT, [], bootVolumes(t, names)).length;
  const plain = count();
  assert.deepEqual([count('A'), count('A', 'B'), count('A', 'B', 'C')], [2 * plain, 3 * plain, 4 * plain]);
});

// Batch 16, fix round 1 (breaker W8). The CLI follows the links of a rule's folder (the test on the boot volume above), so a
// rule on a link in the agent worktrees folder is a rule on what it leads to. Wrong implementations this catches: an entry
// compared by its own path only, so a link to this worktree's knowledge is denied and every search there finds nothing;
// every link skipped, so one to another worktree or to a folder outside stays readable.
test('breaker fr1 W8: a link in the agent worktrees folder that leads into the session\'s own worktree is not denied; one that leads elsewhere is', (t) => {
  const { root, main, worktree } = mainCheckout(t);
  const trees = path.join(main, '.claude', 'worktrees');
  const x = worktree(path.join(trees, 'x'), 'x');
  const y = worktree(path.join(trees, 'y'), 'y');
  fs.mkdirSync(path.join(x, 'knowledge'));
  fs.mkdirSync(path.join(root, 'outside'));
  try {
    for (const [name, to] of [['own', path.join(x, 'knowledge')], ['other', y], ['away', path.join(root, 'outside')]]) fs.symlinkSync(to, path.join(trees, name));
  } catch (e) { if (e.code !== 'EPERM' && e.code !== 'EACCES') throw e; t.skip('this system needs a privilege to make a link'); return; }
  const rules = backends.readDenyRules(null, [], x);
  const named = (p) => rules.includes(abs(p)) || rules.includes(abs(path.join(p, '**')));
  assert.deepEqual(['own', 'other', 'away', 'y'].filter((n) => named(path.join(trees, n))), ['other', 'away', 'y']);
});

// Batch 16, breaker r4 F2(i): some characters are canonical singletons: their NFC and NFD forms agree, and both differ from
// the character (the Ohm, Kelvin and Angstrom signs, U+037E, U+0387, U+1FEF, the CJK compatibility ideographs). A name
// holding one passed r3's check (NFC compared with NFD), got rules for two spellings, and the Mac opens it under a mix of
// them (two Ohm signs open as an Ohm sign then an Omega). Wrong implementations this catches: r3's check, which passes every
// singleton; a list of the Ohm, Kelvin and Angstrom signs only, which passes the Greek ano teleia, the varia and a CJK
// compatibility ideograph. A plain K, ; or ` (F2(ii), which opens under a singleton too) is the owner's decision: it builds.
test('breaker r4 F2(i): readDenyRules refuses a path not already in both NFC and NFD (a canonical singleton), naming it; Greek Omega, sharp s, CJK and plain K still build', (t) => {
  const root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'git-wall-single-')));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const singles = { 'Ohm signs': 'ΩΩ', 'Kelvin sign': 'Kilo', 'Angstrom sign': 'Ångstrom', 'Greek question mark': 'st;te', 'Greek ano teleia': 'a·b', 'Greek varia': 'a`b', 'CJK compatibility ideograph': 'x豈' };
  const notRefused = [];
  for (const [kind, name] of Object.entries(singles)) {
    const p = path.join(root, name);
    const builds = { 'a run folder': () => backends.readDenyRules(path.join(p, 'runs')), 'a case folder': () => backends.readDenyRules(null, [p]), 'a denied file': () => backends.readDenyRules(null, [], REPO_ROOT, [path.join(p, 'directory.json')]) };
    for (const [where, build] of Object.entries(builds)) {
      try { build(); notRefused.push(`${kind}, ${where}`); } catch (e) { if (!/a deny rule cannot hold this path \(its letters have more than one Unicode spelling/.test(e.message) || !e.message.includes(p)) notRefused.push(`${kind}, ${where}: ${e.message}`); }
    }
  }
  assert.deepEqual(notRefused, [], 'each of these built its rules, or was refused for another reason');
  // still built: letters with one spelling only, and the plain characters a singleton folds to
  for (const one of ['ΩΩ', 'Straße', '豈', 'Kilo', 'st;te', 'a`b', 'a·b']) {
    assert.ok(backends.readDenyRules(null, [path.join(root, one)]).includes(abs(path.join(root, one, '**'))), one);
  }
});
