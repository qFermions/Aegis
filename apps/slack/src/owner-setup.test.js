'use strict';
require('../../../scripts/adapters/socket-tripwire.js');
// Batch 16, task 24: the owner's setup page (docs/aegis/slack/owner-setup.md) against the manifest the owner pastes into
// Slack (apps/slack/manifest.yml), and the two double-click files the page starts with (Start Aegis Slack.command and
// .cmd at the repository root). Nothing here opens a socket; the .command is run by bash with a made-up node on its PATH.

const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const test = require('node:test');

const REPO = path.resolve(__dirname, '..', '..', '..');
const MANIFEST = path.join(REPO, 'apps', 'slack', 'manifest.yml');
const PAGE = path.join(REPO, 'docs', 'aegis', 'slack', 'owner-setup.md');
const MAC = path.join(REPO, 'Start Aegis Slack.command');
const WIN = path.join(REPO, 'Start Aegis Slack.cmd');

// The items of one YAML list by its key, read by indentation with comments skipped: enough for the manifest's two lists
// (a list item may sit at its key's indentation, as YAML allows).
function yamlList(text, key) {
  const lines = text.split(/\r?\n/);
  const at = lines.findIndex((l) => new RegExp(`^\\s*${key}:\\s*(?:#.*)?$`).test(l));
  if (at < 0) return null;
  const indent = lines[at].search(/\S/);
  const items = [];
  for (const line of lines.slice(at + 1)) {
    if (/^\s*(?:#.*)?$/.test(line)) continue;
    const item = /^(\s*)- ([^\s#]+)\s*(?:#.*)?$/.exec(line);
    if (item && item[1].length >= indent) { items.push(item[2]); continue; }
    if (line.search(/\S/) <= indent) break;
  }
  return items;
}
// The page's one list: "- Bot scopes: `a`, `b`" and "- Bot events: `c`"
const pageList = (text, label) => {
  const line = new RegExp(`^- ${label}: (.+)$`, 'm').exec(text);
  return line ? [...line[1].matchAll(/`([^`]+)`/g)].map((m) => m[1]) : null;
};
const count = (text, word) => (text.match(new RegExp(`(?<![\\w:.])${word.replace(/[.]/g, '\\.')}(?![\\w:.])`, 'g')) || []).length;

// Wrong implementation it catches: a page that leaves out a scope the manifest asks for (files:read), lists one the
// manifest does not (chat:write.public), names another event, keeps a second list elsewhere on the page that can drift
// from the first, or a reader that finds nothing on both sides (two empty sets would compare equal).
test('(b) the scopes and bot events on owner-setup.md are the manifest\'s, listed in one place', () => {
  const manifest = fs.readFileSync(MANIFEST, 'utf8');
  const page = fs.readFileSync(PAGE, 'utf8');
  const fromManifest = { scopes: yamlList(manifest, 'bot'), events: yamlList(manifest, 'bot_events') };
  const fromPage = { scopes: pageList(page, 'Bot scopes'), events: pageList(page, 'Bot events') };
  for (const [side, lists] of [['the manifest', fromManifest], ['the page', fromPage]]) {
    assert.ok(lists.scopes && lists.scopes.length, `${side} lists bot scopes`);
    assert.ok(lists.events && lists.events.length, `${side} lists bot events`);
  }
  assert.deepEqual(new Set(fromPage.scopes), new Set(fromManifest.scopes));
  assert.deepEqual(new Set(fromPage.events), new Set(fromManifest.events));
  for (const word of [...fromManifest.scopes, ...fromManifest.events]) assert.equal(count(page, word), 1, `${word} is named once on the page, in its list`);
});

// Wrong implementation it catches: a page longer than 15 steps, or a step with no source and fetch date (the owner cannot
// tell where it came from or how old it is), or a page that does not start with the no-token demo.
test('owner-setup.md: at most 15 numbered steps, the double-click first, each step naming its source and when it was read', () => {
  const page = fs.readFileSync(PAGE, 'utf8');
  const steps = page.split(/\r?\n(?=\d+\. )/).slice(1).map((s) => s.split(/\r?\n(?=#)/)[0]);
  assert.ok(steps.length >= 3 && steps.length <= 15, `${steps.length} steps`);
  assert.deepEqual(steps.map((s) => Number(/^(\d+)\./.exec(s)[1])), steps.map((s, i) => i + 1), 'numbered 1 to n, in one list');
  assert.match(steps[0], /Start Aegis Slack\.command/);
  for (const s of steps) assert.match(s, /Sources?: .+\b(?:fetched|read) 2026-\d\d-\d\d\b/, s.slice(0, 80));
});

const FAKE_NODE = '#!/bin/sh\nif [ "$1" = "-p" ]; then echo "$FAKE_NODE_MAJOR"; exit 0; fi\necho "fake node ran: $*"\n';
// /bin/mkdir by its full path: the PATH the .command runs with holds only dirname, node and npm
const FAKE_NPM = '#!/bin/sh\necho "fake npm ran: $*"\n/bin/mkdir -p apps/slack/node_modules/@slack/bolt\n';

// The .command copied into a folder of its own, run by bash with a PATH holding only dirname and, as asked, a made-up node
// (answering FAKE_NODE_MAJOR to -p) and npm. Returns { code, out }.
function runMac(t, { node = null, npm = false, library = false, input = '', args = [] } = {}) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'aegis-slack-command-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const bin = path.join(root, 'bin');
  const kit = path.join(root, 'kit');
  fs.mkdirSync(bin);
  fs.mkdirSync(kit);
  fs.symlinkSync(spawnSync('/bin/sh', ['-c', 'command -v dirname'], { encoding: 'utf8' }).stdout.trim(), path.join(bin, 'dirname'));
  if (node) fs.writeFileSync(path.join(bin, 'node'), FAKE_NODE, { mode: 0o755 });
  if (npm) fs.writeFileSync(path.join(bin, 'npm'), FAKE_NPM, { mode: 0o755 });
  if (library) fs.mkdirSync(path.join(kit, 'apps', 'slack', 'node_modules', '@slack', 'bolt'), { recursive: true });
  const script = path.join(kit, path.basename(MAC));
  fs.copyFileSync(MAC, script);
  const r = spawnSync('/bin/bash', [script, ...args], { input, encoding: 'utf8', env: { PATH: bin, HOME: root, FAKE_NODE_MAJOR: String(node) } });
  return { code: r.status, out: `${r.stdout}${r.stderr}` };
}

// Wrong implementation it catches: a .command without its executable bit (a double-click says it cannot be run), one that
// runs from wherever Terminal starts (there is no apps/slack/src/launch.js there), runs on any Node (an old one fails with a
// syntax error a non-coder cannot read), compares the version as text ("100" before "24"), runs the launcher with its
// library missing (a stack trace), installs the library without asking, or drops the options given to it; and a .cmd
// that names another entry point or does not check Node 24.
test('the double-click files: the Mac one checks Node 24 and the app\'s library, asks before it installs, and runs the launcher from its own folder', { skip: process.platform === 'win32' && 'bash and the executable bit are for the Mac file' }, (t) => {
  assert.ok(fs.existsSync(path.join(REPO, 'apps', 'slack', 'src', 'launch.js')), 'the entry point both files run');
  assert.notEqual(fs.statSync(MAC).mode & 0o111, 0, 'the .command is executable');
  const mac = fs.readFileSync(MAC, 'utf8');
  assert.match(mac, /^#!\/bin\/bash\n/);

  const none = runMac(t);
  assert.equal(none.code, 1);
  assert.match(none.out, /Node\.js 24/);
  assert.match(none.out, /https:\/\/nodejs\.org/);
  const old = runMac(t, { node: 22 });
  assert.equal(old.code, 1);
  assert.match(old.out, /Node\.js 24 or newer/);
  assert.match(old.out, /has Node\.js 22/);
  assert.doesNotMatch(old.out, /fake node ran/);

  const declined = runMac(t, { node: 24, npm: true, input: 'n\n' });
  assert.equal(declined.code, 1);
  assert.match(declined.out, /npm ci --ignore-scripts --prefix apps\/slack/);
  assert.doesNotMatch(declined.out, /fake (?:npm|node) ran/);
  const accepted = runMac(t, { node: 24, npm: true, input: 'y\n', args: ['--fake-session'] });
  assert.equal(accepted.code, 0, accepted.out);
  assert.match(accepted.out, /fake npm ran: ci --ignore-scripts --prefix apps\/slack\n/);
  assert.match(accepted.out, /fake node ran: apps\/slack\/src\/launch\.js --fake-session\n/);

  const ready = runMac(t, { node: 100, library: true, args: ['--state', 'a folder'] });
  assert.equal(ready.code, 0, ready.out);
  assert.match(ready.out, /fake node ran: apps\/slack\/src\/launch\.js --state a folder\n/);

  const win = fs.readFileSync(WIN, 'utf8');
  assert.match(win, /cd \/d "%~dp0"/);
  assert.match(win, /where node/);
  assert.match(win, />= 24/);
  assert.match(win, /node apps\\slack\\src\\launch\.js %\*/);
});
