'use strict';
// paths.js: where the judged-eval runner may read case files and write results.
//
// - A case file (and a thresholds file) is refused when the given path, before any
//   resolution, is inside the repository working tree, or when its real path (symlinks
//   followed with fs.realpathSync) is. Case files hold the expected decisions a judge
//   grades against, so they live outside the repository; the DEV set in this directory
//   is copied to a temporary file before a run. The folder a case file is read from is
//   denied to the system under test (caseFolders), so it must not be a folder that holds
//   the repository: the case file goes in a folder of its own.
// - A results directory outside the repository is allowed. One inside it is allowed only
//   when `git check-ignore -q` says it is ignored and `git ls-files` lists nothing under
//   it, so a run never writes into a tracked path. Symlinks on the way are followed.
// - The default results directory is <repo>/.aegis-state/evals/<run-id>/ (.aegis-state/
//   is gitignored). A run id is a UTC timestamp plus random hex.

const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');

const REPO_ROOT = path.resolve(__dirname, '..', '..', '..');

class PathRefused extends Error {
  constructor(message) {
    super(message);
    this.name = 'PathRefused';
  }
}

function isInside(child, parent) {
  const rel = path.relative(parent, child);
  return rel === '' || (!rel.startsWith(`..${path.sep}`) && rel !== '..' && !path.isAbsolute(rel));
}

function repoRoots(repoRoot = REPO_ROOT) {
  const given = path.resolve(repoRoot);
  let real = given;
  try { real = fs.realpathSync(given); } catch { /* keep the given form */ }
  return { given, real };
}

function insideRepo(p, roots) {
  return isInside(p, roots.given) || isInside(p, roots.real);
}

// An input file (case file, thresholds file) that must live outside the repository.
// Returns its real path; throws PathRefused.
function refuseInsideRepo(file, label, { repoRoot = REPO_ROOT } = {}) {
  if (typeof file !== 'string' || file === '') throw new PathRefused(`${label}: a path is required`);
  const roots = repoRoots(repoRoot);
  const abs = path.resolve(file);
  if (insideRepo(abs, roots)) throw new PathRefused(`${label} is inside the repository working tree: copy it to a file outside the repository (for example under the system temporary directory) and pass that path`);
  let real;
  try { real = fs.realpathSync(abs); } catch { throw new PathRefused(`${label} cannot be read (no such file)`); }
  if (insideRepo(real, roots)) throw new PathRefused(`${label} resolves (through a symlink) to a file inside the repository working tree: copy the file outside the repository and pass that path`);
  return real;
}

// The default macOS and Windows file systems ignore case, so there a path spelled in another case is the
// same folder. The Mac's also ignores Unicode form and folds full case (breaker r2 A5, measured on APFS in
// docs/aegis/demo/evidence/batch16/breaker-r2/wall-fix/a5-apfs-measure.txt), so the path is put in NFC, lowered through upper case
// (the sharp s gives ss, the fi ligature fi, a long s s) and put in NFC again (a case mapping can leave a letter
// decomposed). shortcut: a case-sensitive volume on those systems is folded too, Windows does not fold Unicode form,
// and a dotless i folds to i (APFS keeps them apart); each joins more paths than the volume does, so only a decision
// that refuses may use it (caseFolders here, the checkResultsDir of retrieval/run.js and replay.js, replay.js's
// outsideRepo, thread/run.js's checkOut, backends.js's inWorktree, which only adds rules, and apps/slack/src/config.js's
// load checks); upgrade if a run on such a volume is refused wrongly. A decision that allows uses insideOnDisk below
// (code review r2: a fold there let a dotless-i twin pass as the repository, --out or the session's own worktree);
// retrieval/run.js folds only the name of a path insideOnDisk joined, and its hit still folds two names inside the
// repository, a measurement that counts two files whose names differ by a dotless i as one.
const foldCase = (p) => (process.platform === 'darwin' || process.platform === 'win32' ? p.normalize('NFC').toLowerCase().toUpperCase().toLowerCase().normalize('NFC') : p);

// For a decision that allows (code review r2 of batch 16): child is parent or below it, joining no more paths than the
// file system does and no more than foldCase did. Spelled alike (compared as strings, since path.win32 folds case), or
// joined by foldCase and by the volume too: one of child's folders, walking up, is parent's own entry by device and
// inode (lstat: a link is an entry of its own, as a spelled compare does not follow it either). So a name the volume
// opens in another case or Unicode form joins, one it keeps apart (a dotless i on APFS, any case on a case-sensitive
// volume, an NTFS name its upcase table keeps apart) does not, and neither does a spelling the fold never joined (the
// Mac's /System/Volumes/Data path of a firmlinked folder, a bind mount); a path that does not exist joins only as
// spelled. An inode of 0 (some network and FAT volumes give every file one) names no entry.
const entryId = (p) => { try { const s = fs.lstatSync(p, { bigint: true }); return s.ino ? `${s.dev}:${s.ino}` : null; } catch { return null; } };
function insideOnDisk(child, parent) {
  const [c, p] = [path.resolve(child), path.resolve(parent)];
  if (c === p || c.startsWith(p.endsWith(path.sep) ? p : p + path.sep)) return true;
  const id = isInside(foldCase(c), foldCase(p)) && entryId(p);
  for (let a = c; id; a = path.dirname(a)) {
    if (entryId(a) === id) return true;
    if (a === path.dirname(a)) break;
  }
  return false;
}

// The folders a case file is read from, which the system under test is denied (batch 11, task 7): the folder
// of the path as given and the folder the file really sits in (they differ when the file is a link). Throws
// PathRefused when one of them, as given or resolved, is the repository or holds it (the home folder, the
// root): denying such a folder would deny the runbooks too. `real` is the file's real path.
function caseFolders(file, real, { repoRoot = REPO_ROOT } = {}) {
  const roots = repoRoots(repoRoot);
  const folders = [...new Set([path.dirname(path.resolve(file)), path.dirname(real)])];
  for (const dir of folders) {
    for (const form of [dir, effectivePath(dir)]) {
      if ([roots.given, roots.real].some((root) => isInside(foldCase(root), foldCase(form)))) {
        throw new PathRefused('the case file sits in a folder that holds the repository (for example the home folder), and the system under test is denied the case file\'s folder, which would deny it the repository too: put the case file in a folder of its own and pass that path');
      }
    }
  }
  return folders;
}

// The path a directory will really have: the nearest existing ancestor resolved, plus the rest.
function effectivePath(dir) {
  const abs = path.resolve(dir);
  const rest = [];
  let cur = abs;
  for (;;) {
    try {
      const real = fs.realpathSync(cur);
      return rest.length ? path.join(real, ...rest.reverse()) : real;
    } catch {
      const parent = path.dirname(cur);
      if (parent === cur) return abs;
      rest.push(path.basename(cur));
      cur = parent;
    }
  }
}

function defaultGit(args, cwd) {
  try {
    const stdout = execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
    return { code: 0, stdout };
  } catch (e) {
    return { code: typeof e.status === 'number' ? e.status : 128, stdout: e.stdout ? String(e.stdout) : '' };
  }
}

// Throws PathRefused when results may not be written to dir. Returns the effective path.
function checkResultsDir(dir, { repoRoot = REPO_ROOT, git = defaultGit } = {}) {
  if (typeof dir !== 'string' || dir === '') throw new PathRefused('results directory: a path is required');
  const roots = repoRoots(repoRoot);
  const eff = effectivePath(dir);
  const abs = path.resolve(dir);
  const targets = [abs, eff].filter((p) => insideRepo(p, roots));
  for (const p of targets) {
    const base = isInside(p, roots.real) ? roots.real : roots.given;
    const rel = path.relative(base, p).split(path.sep).join('/');
    if (rel === '' || rel === '.git' || rel.startsWith('.git/')) throw new PathRefused('results directory is the repository root or its .git folder');
    const ignored = git(['check-ignore', '-q', '--', rel], base);
    if (ignored.code !== 0) throw new PathRefused('results directory is inside the repository and not ignored by git: choose a directory under .aegis-state/ or outside the repository');
    const tracked = git(['ls-files', '--', rel], base);
    if (tracked.code !== 0 || tracked.stdout.trim() !== '') throw new PathRefused('results directory is inside the repository and holds tracked files');
  }
  return eff;
}

function newRunId(now = new Date(), random = crypto.randomBytes) {
  const stamp = now.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}Z$/, 'Z');
  return `${stamp}-${random(4).toString('hex')}`;
}

function defaultResultsDir(runId, repoRoot = REPO_ROOT) {
  return path.join(repoRoot, '.aegis-state', 'evals', runId);
}

module.exports = { REPO_ROOT, PathRefused, isInside, repoRoots, foldCase, insideOnDisk, refuseInsideRepo, caseFolders, checkResultsDir, effectivePath, newRunId, defaultResultsDir };
