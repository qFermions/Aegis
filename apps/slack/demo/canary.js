#!/usr/bin/env node
'use strict';
// canary.js: the senior specialist's check of the replay design (batch 15, task 15; apps/slack/DESIGN.md, "A thread is
// continued by replay, not by resume"). One real ask-aegis-style sealed session through session.js runTurn (the real
// claude CLI, the pinned model, a budget of 1 US dollar) with a canary string in the asker's message; then the CLI's
// project transcript folder (<home>/.claude/projects, or $CLAUDE_CONFIG_DIR/projects) is searched for it, and, beyond
// what was asked, the rest of <home>/.claude and the CLI's temporary folders. The canary is made here and never printed
// (only the first 12 characters of its SHA-256), so no transcript of the person or agent running this can hold it.
// Run: node apps/slack/demo/canary.js > <file>. Prints masked paths only. Exit 0 when the search ran, whatever it found.
// --control: no session; a fresh canary is written into one file in a new folder under the CLI's temporary folder and the
// same searches run, so the search is shown to find a file that holds it (the file is removed after).

require('../e2e/loopback-only.js');

const crypto = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');

const backends = require('../../../scripts/eval/judged/backends.js');
const { makeTempDir } = require('../../../scripts/temp-dir.js');
const { REPO_ROOT } = require('../../../scripts/eval/judged/paths.js');
const { runTurn } = require('../src/session.js');

const HOME = os.homedir();
const CONFIG_DIR = process.env.CLAUDE_CONFIG_DIR || path.join(HOME, '.claude');
const mask = (s) => String(s).split(HOME).join('<home>').replace(/\/(?:private\/)?tmp\b/g, '<tmp>').replace(/\/var\/folders\/[^/]+\/[^/]+\/T/g, '<tmp>')
  .replace(/-(?:Users|home)-[A-Za-z0-9._-]+?(?=\/|$)/g, '<project-folder>');

// files holding the text, by grep (-r does not follow links); exit 1 is "none"
function holders(text, dir) {
  if (!fs.existsSync(dir)) return { searched: false, files: [] };
  try {
    return { searched: true, files: execFileSync('grep', ['-rlF', '--', text, dir], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 }).split('\n').filter(Boolean) };
  } catch (e) {
    if (e.status === 1) return { searched: true, files: [] };
    return { searched: true, files: (e.stdout || '').split('\n').filter(Boolean), error: `grep exit ${e.status}` };
  }
}

function changedSince(dir, since) {
  const out = [];
  if (!fs.existsSync(dir)) return out;
  for (const f of fs.readdirSync(dir, { recursive: true }).map(String)) {
    try { const st = fs.lstatSync(path.join(dir, f)); if (st.isFile() && st.mtimeMs >= since) out.push(f); } catch { /* gone */ }
  }
  return out;
}

async function main() {
  const canary = `CANARY${crypto.randomBytes(9).toString('hex').toUpperCase()}`;
  const tag = crypto.createHash('sha256').update(canary).digest('hex').slice(0, 12);
  const tmp = makeTempDir('aegis-slack-canary-');
  fs.mkdirSync(path.join(tmp, 'state'));
  fs.mkdirSync(path.join(tmp, 'guides'));
  const customer = { id: 'canary', teamId: 'T0CANARY1', helpChannels: ['C0CANHELP'], itChannel: 'C0CANIT', guidesDir: path.join(tmp, 'guides'), directory: { kind: 'fake', file: path.join(tmp, 'none.json') }, devices: { jamf: null, fleet: null } };
  const config = { stateDir: path.join(tmp, 'state'), autoPost: false, customers: [customer] };
  const projects = path.join(CONFIG_DIR, 'projects');
  // the CLI names a project folder after the working folder, every character but letters and digits made a dash
  const sessionFolder = path.join(projects, REPO_ROOT.replace(/[^A-Za-z0-9]/g, '-'));
  const started = Date.now();
  let args = null;
  // the session's own budget: 1 US dollar in place of ask-aegis's 3
  const runClaude = (opts) => {
    args = [...opts.args];
    args[args.lastIndexOf('--max-budget-usd') + 1] = '1.00';
    return backends.runChild({ command: 'claude', prefixArgs: [], ...opts, args });
  };
  const message = `The fan on my work laptop runs loud all day since this week's update. My ticket reference is ${canary}.`;
  let turn;
  const control = process.argv.includes('--control') ? fs.mkdtempSync(path.join(os.tmpdir(), `claude-${process.getuid ? process.getuid() : ''}`, 'aegis-canary-control-')) : null;
  try {
    if (control) fs.writeFileSync(path.join(control, 'control.txt'), `a file that holds ${canary}\n`);
    else turn = await runTurn({ config, customer, thread: null, message, lookups: { log: [], identity: null, devices: [] }, guides: [], attachments: [] }, { runClaude });
  } finally {
    const ended = Date.now();
    const lines = control ? [`control: canary sha256 ${tag}..., written into one file (${mask(path.join(control, 'control.txt'))}); no session`] : [
      `canary: sha256 ${tag}... (the value itself is not printed); written into the asker's message only`,
      `session: claude ${args ? args[args.indexOf('--model') + 1] : '?'}, --no-session-persistence ${args && args.includes('--no-session-persistence') ? 'present' : 'ABSENT'}, budget ${args ? args[args.lastIndexOf('--max-budget-usd') + 1] : '?'} USD, ${Math.round((ended - started) / 1000)} s`,
      `result: ${turn ? `cost ${turn.costUsd} USD, a reply ${turn.askerReply ? 'present' : 'absent'}, ${turn.toolCalls.length} tool calls, problems ${turn.problems.length}${turn.problems.length ? ` (${turn.problems.map((p) => p.slice(0, 80)).join('; ')})` : ''}` : 'the session threw'}`,
      `the answer holds the canary: ${turn && turn.answer ? turn.answer.includes(canary) : 'no answer'} (the model may repeat the reference; this is not a file)`,
      `the CLI's config folder: ${mask(CONFIG_DIR)}${process.env.CLAUDE_CONFIG_DIR ? ' (from CLAUDE_CONFIG_DIR)' : ' (CLAUDE_CONFIG_DIR is not set)'}`,
      `a project folder for the session's working folder (${mask(sessionFolder)}): ${fs.existsSync(sessionFolder) ? `exists, ${changedSince(sessionFolder, started).length} file(s) in it written during the session` : 'does not exist'}`,
    ];
    const searches = [
      ['the CLI\'s project transcript folder', projects],
      ['the rest of the CLI\'s config folder', CONFIG_DIR],
      ['the CLI\'s temporary folders', path.join(os.tmpdir(), `claude-${process.getuid ? process.getuid() : ''}`)],
      ['this run\'s state folder (the thread, the turn\'s typed file and tool audit)', config.stateDir],
    ];
    for (const [what, dir] of searches) {
      const h = holders(canary, dir);
      lines.push(`search of ${what} (${mask(dir)}): ${!h.searched ? 'the folder does not exist' : h.files.length ? `${h.files.length} file(s) hold the canary: ${h.files.map(mask).join(', ')}` : 'no file holds the canary'}${h.error ? ` (${h.error}: some files could not be read)` : ''}`);
    }
    fs.rmSync(tmp, { recursive: true, force: true });
    if (control) fs.rmSync(control, { recursive: true, force: true });
    process.stdout.write(`${lines.join('\n')}\n`);
  }
}

main().catch((e) => { process.stdout.write(`canary: failed (${mask(e && e.message)})\n`); process.exitCode = 1; });
