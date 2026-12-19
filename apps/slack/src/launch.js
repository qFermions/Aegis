#!/usr/bin/env node
'use strict';
// launch.js: the owner's no-token demo of the Slack front door (batch 16, task 24), run by the double-click files
// Start Aegis Slack.command (Mac) and Start Aegis Slack.cmd (Windows) at the repository root. It starts the fake Slack
// (e2e/fake-slack.js) on 127.0.0.1, the real app against the demo company in config/demo-company/ through simulated.js
// (draft only: no token, no poster, the auto-post switch off), and the review page (page.js) on 127.0.0.1, then opens
// the page in the default browser. Sessions are real claude CLI sessions, or with --fake-session src/fakes.js's
// fakeRunClaude answering a fixed text that says it is simulated. Threads and drafts go to a state folder outside the
// repository: a new one under the system's temporary folder, or the one named with --state.
//
//   node apps/slack/src/launch.js [--fake-session] [--state <folder outside the Aegis folder>] [--no-open]
//
// loopback-only.js is required first: no socket of this process can reach another machine. The claude CLI a real session
// starts is its own process and talks to the model's API as it always does.

require('../e2e/loopback-only.js');

const fs = require('node:fs');
const path = require('node:path');
const { spawn } = require('node:child_process');

const { REPO_ROOT } = require('../../../scripts/eval/judged/paths.js');
const { makeTempDir } = require('../../../scripts/temp-dir.js');
const { insideRepo } = require('../../../scripts/ask-aegis.js');
const { startSimulated } = require('./simulated.js');
const { fakeRunClaude, answerWith } = require('./fakes.js');
const { startFakeSlack } = require('../e2e/fake-slack.js');
const { startPage } = require('./page.js');

const DEMO = path.join(REPO_ROOT, 'config', 'demo-company');
const USAGE = 'Usage: node apps/slack/src/launch.js [--fake-session] [--state <folder outside the Aegis folder>] [--no-open]';

// --fake-session's answer: the same fixed text for every message, saying in both posted blocks that it is simulated
const SIM_REPLY = 'This is a simulated answer: no model read your message, so nothing here is about it. Start Aegis Slack without --fake-session, with the claude command line tool logged in, for a real draft.';
const SIM_NOTE = ['Observed: a simulated session; no model read the thread.', 'Likely cause: not known; this is a simulated draft.', 'Smallest check: none.', 'Fix (a person runs it): none. Scope: none. Rollback: none. Read-back: none.', 'Prevention: none.'].join('\n');
const simulatedAnswer = () => answerWith(SIM_REPLY).replace('```aegis-desk', `\`\`\`it-note\n${SIM_NOTE}\n\`\`\`\n\n\`\`\`aegis-desk`);

function parseArgs(argv) {
  const opts = { fakeSession: false, open: true, state: null };
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i];
    if (a === '--fake-session') opts.fakeSession = true;
    else if (a === '--no-open') opts.open = false;
    else if (a === '--state') {
      if (!argv[i + 1] || argv[i + 1].startsWith('--')) throw new Error(`--state needs a folder\n${USAGE}`);
      i += 1;
      opts.state = path.resolve(argv[i]);
    } else throw new Error(`unknown option ${String(a).slice(0, 40)}\n${USAGE}`);
  }
  return opts;
}

// The command that opens a URL in the default browser, never through a shell string: macOS open; Windows cmd's start,
// whose first quoted word is a window title (verbatim, so Node does not escape the quotes); elsewhere none (the URL is
// printed for the person to open).
function openCommand(platform, url) {
  if (platform === 'darwin') return { command: 'open', args: [url], options: {} };
  if (platform === 'win32') return { command: 'cmd', args: ['/c', 'start', '""', url], options: { windowsVerbatimArguments: true } };
  return null;
}
function openInBrowser(url) {
  const how = openCommand(process.platform, url);
  if (!how) return;
  try {
    const child = spawn(how.command, how.args, { stdio: 'ignore', detached: true, ...how.options });
    child.on('error', () => { /* the URL is printed; the person opens it */ });
    child.unref();
  } catch { /* as above */ }
}

// deps: open(url) (the browser; injected in tests), session (startSimulated's session deps; tests only).
async function launch(argv = [], deps = {}) {
  const opts = parseArgs(argv);
  // refused before anything is written: startSimulated writes its config file into the folder before loadConfig refuses it
  if (opts.state && insideRepo(opts.state)) throw new Error('the state folder is inside the Aegis folder; name a folder outside it');
  const stateDir = opts.state || makeTempDir('aegis-slack-demo-');
  fs.mkdirSync(stateDir, { recursive: true, mode: 0o700 });
  const people = Object.entries(JSON.parse(fs.readFileSync(path.join(DEMO, 'directory.json'), 'utf8'))).map(([id, p]) => ({ id, display: p.display }));
  const session = deps.session || (opts.fakeSession ? { runClaude: fakeRunClaude(simulatedAnswer()) } : {});
  const sim = startSimulated({ companyDirs: [DEMO], stateDir, deps: { session } });
  const customer = sim.config.customers[0];
  const slack = await startFakeSlack({ teamId: customer.teamId });
  let page;
  try { page = await startPage({ sim, slack, customer, people, simulated: opts.fakeSession, stateDir }); } catch (e) { await slack.close(); throw e; }
  if (opts.open) (deps.open || openInBrowser)(page.url);
  return { url: page.url, stateDir, simulated: opts.fakeSession, slack, sim, close: async () => { await page.close(); await slack.close(); } };
}

async function main() {
  let running;
  try { running = await launch(process.argv.slice(2)); } catch (e) {
    process.stderr.write(`Aegis Slack did not start: ${e.message}\n`);
    process.exitCode = 1;
    return;
  }
  process.stdout.write([
    `Aegis Slack demo: the review page is at ${running.url}`,
    running.simulated ? 'Sessions: simulated (--fake-session); no model reads the messages.' : 'Sessions: real Aegis sessions through the claude command line tool on this computer; each takes a minute or more.',
    'Slack here is a fake on this computer (127.0.0.1); nothing is sent to a real Slack.',
    `Threads and drafts are kept in ${running.stateDir}`,
    'Leave this window open while you use the page. To stop, press Control and C, or close this window.',
    '',
  ].join('\n'));
  const stop = () => { running.close().finally(() => process.exit(0)); };
  process.once('SIGINT', stop);
  process.once('SIGTERM', stop);
}

if (require.main === module) main();

module.exports = { launch, parseArgs, openCommand };
