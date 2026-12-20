'use strict';
require('../../adapters/socket-tripwire.js');
// paths.test.js: where the judged-eval runner may read and write (capability row 26, B2).
//
// EXPECTED DECISION (written before the module)
// - A case file inside the repository working tree is refused; so is one outside it whose
//   real path (a symlink followed) is inside it. A file outside the repository is accepted
//   and its real path returned.
// - A results directory outside the repository is allowed. One inside a repository is
//   allowed only when git ignores it and lists no tracked file under it.
// - A run id is a UTC timestamp plus random hex.
// Run: node --test scripts/eval/judged/paths.test.js

const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');

const paths = require('./paths.js');

const DEV = path.join(__dirname, 'dev-cases.jsonl');

// Windows refuses symlinks without a privilege; the test is skipped there, never weakened.
function symlinkOrSkip(t, target, link, type) {
  try { fs.symlinkSync(target, link, type); return true; } catch (e) {
    if (e.code === 'EPERM' || e.code === 'EACCES') { t.skip('symlinks are not permitted on this system'); return false; }
    throw e;
  }
}

function tmp(t, prefix = 'aegis-judged-paths-') {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return dir;
}

test('a case file inside the repository is refused, by its given path and by a relative path', () => {
  assert.throws(() => paths.refuseInsideRepo(DEV, 'the case file'), (e) => e instanceof paths.PathRefused && /inside the repository working tree/.test(e.message));
  const rel = path.relative(process.cwd(), DEV);
  assert.throws(() => paths.refuseInsideRepo(rel, 'the case file'), paths.PathRefused);
});

test('a symlink outside the repository that points into it is refused', (t) => {
  const dir = tmp(t);
  const link = path.join(dir, 'cases.jsonl');
  if (!symlinkOrSkip(t, DEV, link, 'file')) return;
  assert.throws(() => paths.refuseInsideRepo(link, 'the case file'), (e) => e instanceof paths.PathRefused && /through a symlink/.test(e.message));
  const dirLink = path.join(dir, 'repo-link');
  if (!symlinkOrSkip(t, path.dirname(DEV), dirLink, 'dir')) return;
  assert.throws(() => paths.refuseInsideRepo(path.join(dirLink, 'dev-cases.jsonl'), 'the case file'), paths.PathRefused);
});

test('a copy outside the repository is accepted; a missing file is refused', (t) => {
  const dir = tmp(t);
  const copy = path.join(dir, 'dev.jsonl');
  fs.copyFileSync(DEV, copy);
  assert.equal(paths.refuseInsideRepo(copy, 'the case file'), fs.realpathSync(copy));
  assert.throws(() => paths.refuseInsideRepo(path.join(dir, 'none.jsonl'), 'the case file'), /cannot be read/);
});

function gitRepo(t) {
  const root = tmp(t, 'aegis-judged-repo-');
  const git = (...args) => execFileSync('git', args, { cwd: root, stdio: ['ignore', 'pipe', 'ignore'] });
  git('init', '-q');
  fs.writeFileSync(path.join(root, '.gitignore'), 'state/\n');
  fs.mkdirSync(path.join(root, 'tracked'));
  fs.writeFileSync(path.join(root, 'tracked', 'a.txt'), 'a\n');
  fs.mkdirSync(path.join(root, 'state', 'forced'), { recursive: true });
  fs.writeFileSync(path.join(root, 'state', 'forced', 'b.txt'), 'b\n');
  git('add', '.gitignore', 'tracked/a.txt');
  git('add', '-f', 'state/forced/b.txt');
  return root;
}

test('results: outside allowed, ignored allowed, not-ignored refused, ignored-but-tracked refused, the root refused', (t) => {
  const root = gitRepo(t);
  const outside = tmp(t);
  assert.equal(paths.checkResultsDir(path.join(outside, 'run1'), { repoRoot: root }), path.join(fs.realpathSync(outside), 'run1'));
  assert.ok(paths.checkResultsDir(path.join(root, 'state', 'evals', 'run1'), { repoRoot: root }).endsWith(path.join('state', 'evals', 'run1')));
  assert.throws(() => paths.checkResultsDir(path.join(root, 'tracked', 'run1'), { repoRoot: root }), /not ignored by git/);
  assert.throws(() => paths.checkResultsDir(path.join(root, 'results'), { repoRoot: root }), /not ignored by git/);
  // an ignored folder that holds a file added with --force: refused (git check-ignore already
  // reads a folder with a tracked file as not ignored; git ls-files is the second guard)
  for (const p of [path.join(root, 'state'), path.join(root, 'state', 'forced')]) {
    assert.throws(() => paths.checkResultsDir(p, { repoRoot: root }), /not ignored by git|holds tracked files/);
  }
  const ignoredButTracked = (args) => (args[0] === 'check-ignore' ? { code: 0, stdout: '' } : { code: 0, stdout: 'state/forced/b.txt\n' });
  assert.throws(() => paths.checkResultsDir(path.join(root, 'state'), { repoRoot: root, git: ignoredButTracked }), /holds tracked files/);
  const gitMissing = () => ({ code: 128, stdout: '' });
  assert.throws(() => paths.checkResultsDir(path.join(root, 'state', 'x'), { repoRoot: root, git: gitMissing }), /not ignored by git/);
  assert.throws(() => paths.checkResultsDir(root, { repoRoot: root }), /repository root/);
});

test('results: a symlink outside the repository that points into a tracked folder is refused', (t) => {
  const root = gitRepo(t);
  const outside = tmp(t);
  const link = path.join(outside, 'into-repo');
  if (!symlinkOrSkip(t, path.join(root, 'tracked'), link, 'dir')) return;
  assert.throws(() => paths.checkResultsDir(path.join(link, 'run1'), { repoRoot: root }), /not ignored by git/);
});

// Batch 16, breaker r2 A5: where foldCase folds letter case (macOS, Windows), the Mac's volume also opens a name under
// another Unicode spelling and folds full case (measured on APFS: docs/aegis/demo/evidence/batch16/breaker-r2/wall-fix/
// a5-apfs-measure.txt): an accented letter in NFC and in NFD, the sharp s and ss, the fi ligature and fi, a long s and s,
// the capital sharp s and ss, and a Greek letter with two marks written two ways are one name each. Catches: the path put
// in NFC and its case folded with toLowerCase alone (the sharp s, the ligature and the long s stay apart).
test('breaker r2 A5: foldCase makes every spelling of one name on a folding volume one path', (t) => {
  if (paths.foldCase('A') === 'A') { t.skip('this system compares paths as they are spelled'); return; }
  const oneName = [['/x/café/guides', '/x/café/guides'], ['/x/straße', '/x/STRASSE'], ['/x/ﬁnance', '/x/finance'], ['/x/ſx', '/x/sx'], ['/x/ẞx', '/x/ssx'], ['/x/Ϊ́x', '/x/ΐx']];
  for (const [a, b] of oneName) assert.equal(paths.foldCase(a), paths.foldCase(b), JSON.stringify([a, b]));
  assert.notEqual(paths.foldCase('/x/a'), paths.foldCase('/x/b'));
  assert.equal(paths.foldCase('/x/a-b_c.d'), '/x/a-b_c.d', 'a plain lower-case path is unchanged');
});

// Batch 16, code review r2: insideOnDisk is the compare of every decision that allows. It joins two paths spelled alike,
// or ones foldCase joins and the volume joins too (one of the child's folders is the parent's own entry by device and
// inode), so it joins no more than the volume does and no more than the fold did before: a dotless-i twin stays apart,
// the folder spelled in upper case joins, and a spelling the volume joins and the fold never did (the Mac's Data volume
// path of a firmlinked folder) stays apart as it was, so nothing the fold refused is now allowed. Wrong implementation
// this catches: the volume's own entries alone, without the fold (the Data volume spelling then counts as inside).
test('code review r2: insideOnDisk joins paths spelled alike, or ones both the fold and the volume join', (t) => {
  const root = fs.realpathSync(tmp(t));
  const repo = path.join(root, 'aegis');
  fs.mkdirSync(path.join(repo, 'docs'), { recursive: true });
  const twin = path.join(root, 'aegıs');
  if (fs.existsSync(twin)) { t.skip('this volume joins a dotless i and i: the twin is the folder itself'); return; }
  fs.mkdirSync(path.join(twin, 'docs'), { recursive: true });
  assert.equal(paths.insideOnDisk(path.join(repo, 'docs', 'not-made.md'), repo), true, 'spelled alike, not made yet');
  assert.equal(paths.insideOnDisk(repo, repo), true, 'the folder itself');
  assert.equal(paths.insideOnDisk(`${repo}-copy`, repo), false, 'a name that starts with the folder\'s');
  assert.equal(paths.insideOnDisk(repo, path.join(repo, 'docs')), false, 'a folder is not inside its child');
  assert.equal(paths.insideOnDisk(path.join(twin, 'docs'), repo), false, 'a dotless-i twin');
  assert.equal(paths.insideOnDisk(path.join(twin, 'not-made.md'), repo), false, 'a dotless-i twin, a file not made yet');
  const upper = path.join(root, 'AEGIS');
  if (fs.existsSync(upper)) assert.equal(paths.insideOnDisk(path.join(upper, 'docs'), repo), paths.foldCase('A') !== 'A', 'spelled in upper case: joined where the fold joins it');
  const data = path.join('/System/Volumes/Data', repo);
  if (!fs.existsSync(data)) { t.diagnostic('the temporary folder has no Data volume spelling here'); return; }
  assert.equal(paths.insideOnDisk(path.join(data, 'docs'), repo), false, 'the Data volume spelling the fold never joined');
});

test('the default results directory is under .aegis-state/evals and is ignored in this repository', () => {
  const id = paths.newRunId(new Date('2026-10-31T12:34:56.789Z'), () => Buffer.from([0xde, 0xad, 0xbe, 0xef]));
  assert.equal(id, '20261031T123456Z-deadbeef');
  assert.match(paths.newRunId(), /^\d{8}T\d{6}Z-[0-9a-f]{8}$/);
  const dir = paths.defaultResultsDir(id);
  assert.equal(path.relative(paths.REPO_ROOT, dir).split(path.sep).join('/'), `.aegis-state/evals/${id}`);
  assert.ok(paths.checkResultsDir(dir));
});
