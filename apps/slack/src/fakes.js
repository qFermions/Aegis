'use strict';
// fakes.js: stand-ins for the in-process tests of the Slack front door (batch 15). Nothing here opens a socket, starts a
// model or reaches Slack: a poster that records its calls, a charter in a temporary repository root, a claude CLI that
// answers in stream-json from memory, and a receiver that hands Bolt an event the way Socket Mode would.

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

// poster.postMessage({ channel, thread_ts, text }) as Slack's chat.postMessage answers it; failOn: the call (1 = first)
// that throws instead.
function fakePoster({ failOn = 0, workspace = 'T0AAAA1' } = {}) {
  const calls = [];
  calls.ts = [];
  return {
    calls,
    workspace: async () => workspace,
    async postMessage(message) {
      calls.push(message);
      if (calls.length === failOn) throw new Error('fake post failure');
      const ts = `1800000000.${String(calls.length).padStart(6, '0')}`;
      calls.ts.push(ts);
      return { ok: true, channel: message.channel, ts };
    },
  };
}

// A temporary repository root whose config/charter.json allows auto-posting (true), refuses it (false), or is missing
// (undefined). An allowing charter names one workspace (batch 16, task 26): by default the fakes' team A, T0AAAA1. The
// caller removes the folder.
function charterRoot(allowed, workspace = 'T0AAAA1') {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'aegis-slack-charter-'));
  fs.mkdirSync(path.join(dir, 'config'));
  if (allowed !== undefined) {
    const entry = allowed ? { owner_allowed: true, workspace, decided_by: '[ADMIN_NAME]', decided_on: '2026-11-20' } : { owner_allowed: false, decided_by: null, decided_on: null };
    fs.writeFileSync(path.join(dir, 'config', 'charter.json'), JSON.stringify({ slack_auto_post: { ...entry, note: 'test charter' } }));
  }
  return dir;
}

// A Fix card the shape check leaves as it is (scripts/ask-aegis.test.js, NEW_ANSWER), with an asker-reply block.
const REPLY = 'Your printer is not broken: its queue is stuck on one job.\n\nA technician will clear it next and will tell you once it prints again.';
function answerWith(reply = REPLY) {
  return [
    'Mode: Fix card', '## Fix', "**What's wrong:** The printer queue on [DEVICE_NAME] is stuck.", '**Do this:**',
    '1. Open Settings > Printers on [DEVICE_NAME].', '2. Open the queue and look at the first job.', '3. Note the error the job shows.',
    '**Done when:** a test page prints.', '**Stop if:** the queue shows a driver error.', '**Tell the user now:** We are looking at the printer queue.',
    '**Tell the user when done:** Your printer works again; try one page.', '', '## Details', 'More detail for the tech.', '',
    ...(reply === null ? [] : ['```asker-reply', reply, '```', '']), '```aegis-desk', 'Gate: none', '```',
  ].join('\n');
}

// The stream-json a print-mode claude writes: init, the answer, the result.
function streamOf(answer, { cost = 0.12 } = {}) {
  return [
    { type: 'system', subtype: 'init', model: 'claude-opus-5-5', session_id: 'fake-session', tools: ['Read', 'Grep', 'Glob'], mcp_servers: [] },
    { type: 'assistant', message: { content: [{ type: 'text', text: answer }] } },
    { type: 'result', subtype: 'success', is_error: false, result: answer, total_cost_usd: cost, num_turns: 3, session_id: 'fake-session' },
  ].map((e) => JSON.stringify(e)).join('\n');
}

// runClaude({ args, cwd, env, timeoutMs }) as backends.runChild resolves it, from memory. answer: the answer text, or a
// function of the call; run: fields that replace the run's own (state TIMEOUT, say). Each call is kept with its prompt
// and the typed file's text at the time of the call.
function fakeRunClaude(answer = answerWith(), run = {}) {
  const calls = [];
  const fn = async (opts) => {
    const call = { ...opts, prompt: opts.args[opts.args.indexOf('-p') + 1], typed: null };
    const mcp = opts.args[opts.args.indexOf('--mcp-config') + 1];
    try {
      const serverArgs = JSON.parse(mcp).mcpServers['aegis-tools'].args;
      call.typedFile = serverArgs[serverArgs.indexOf('--typed') + 1];
      call.typed = fs.readFileSync(call.typedFile, 'utf8');
    } catch { /* no tool server or no typed file */ }
    calls.push(call);
    const text = typeof answer === 'function' ? answer(call) : answer;
    return { state: 'OK', reason: null, stdout: streamOf(text), code: 0, signal: null, duration_ms: 1, ...run };
  };
  fn.calls = calls;
  return fn;
}

// A custom Bolt receiver that opens nothing: the test hands it an Events API envelope and it passes it to the App, as the
// Socket Mode receiver does after it acknowledges the envelope.
class InjectingReceiver {
  constructor() { this.inits = 0; this.acks = 0; }
  init(app) { this.app = app; this.inits += 1; }
  start() { return Promise.resolve(); }
  stop() { return Promise.resolve(); }
  send(body) { return this.app.processEvent({ body, ack: async () => { this.acks += 1; } }); }
}

// An Events API envelope for one message event. fields go into the event; envelope fields beside it.
let eventCount = 0;
function messageBody(teamId, fields = {}, envelope = {}) {
  eventCount += 1;
  return { token: 'fake-verification', team_id: teamId, api_app_id: 'A0AEGIS', type: 'event_callback', event_id: `Ev${eventCount}`, event_time: 1700000000, ...envelope, event: { type: 'message', channel_type: 'channel', user: 'U0ASKER', ...fields } };
}

// Bolt's Logger, silent; what it was told is kept.
function silentLogger() {
  const said = [];
  const keep = (level) => (...args) => { said.push([level, args.map(String).join(' ')]); };
  return { said, debug: keep('debug'), info: keep('info'), warn: keep('warn'), error: keep('error'), setLevel() {}, getLevel: () => 'debug', setName() {} };
}

// The adapters builder's modules, as fakes that record their calls (apps/slack/DESIGN.md interfaces).
const LOOKUPS = Object.freeze({ log: [{ kind: 'directory', query: 'U0ASKER', ok: true, summary: 'account found' }], identity: { account: '[UPN]', display: '[FIRST_NAME]', deviceSerials: [] }, devices: [] });
function fakeAdapters({ lookups = LOOKUPS, lookupsFail = false } = {}) {
  const calls = { lookups: [], guides: [], images: [] };
  return {
    calls,
    runLookups: async (args) => { calls.lookups.push(args); if (lookupsFail) throw new Error('fake directory down'); return lookups; },
    guidesFor: (customer) => ({ find: (words, opts) => { calls.guides.push({ customer: customer.id, words, opts }); return [{ path: 'printers.md', excerpt: 'Clear the queue first.' }]; } }),
    fetchImages: async (files, client, destDir) => { calls.images.push({ files, destDir }); return files.map((f) => ({ name: f.name, path: path.join(destDir, f.name), mimetype: f.mimetype, bytes: 10 })); },
    lookupClaimProblems: () => [],
  };
}

// A small invented company folder in the batch 16 format (company.json, directory.json, devices.json, guides/), written
// under parent as company-<x>; x is one capital letter. change(files) may edit the parsed files first; a file set to
// undefined is left out, and a string is written as it is. Person U0SIM<x>01 has serial SIM<x>0001, in both MDMs;
// U0SIM<x>02 has none. Returns the folder.
function companyFolder(parent, x, change = (f) => f) {
  const dir = path.join(parent, `company-${x.toLowerCase()}`);
  const serial = `SIM${x}0001`;
  const files = change({
    'company.json': { id: `company-${x.toLowerCase()}`, label: `Test company ${x}`, stack: 'microsoft', teamId: `T0SIM${x}01`, helpChannel: `C0SIM${x}HELP`, itChannel: `C0SIM${x}IT`, setup: `An invented company ${x} on [@Aegion_DOMAIN]. It runs Microsoft 365; Macs are in Jamf Pro and every computer reports to Fleet.`, note: 'Invented for a test.' },
    'directory.json': { [`U0SIM${x}01`]: { account: `ash${x.toLowerCase()}@[@Aegion_DOMAIN]`, display: 'Ash', deviceSerials: [serial] }, [`U0SIM${x}02`]: { account: `birch${x.toLowerCase()}@[@Aegion_DOMAIN]`, display: 'Birch', deviceSerials: [] } },
    'devices.json': {
      jamf: { [serial]: { id: '1', general: { name: 'placeholder-mac', lastContactTime: '2026-12-01T09:00:00Z', remoteManagement: { managed: true } } } },
      fleet: { [serial]: { id: 1, hostname: 'placeholder-mac', platform: 'darwin', status: 'online', seen_time: '2026-12-12T09:00:00Z', hardware_serial: serial, disk_encryption_enabled: true, mdm: { enrollment_status: 'On (automatic)' } } },
    },
    guides: { 'printers.md': `# Printers at company ${x}\n\nA stuck print queue is cleared on the print server first.\n` },
  });
  fs.mkdirSync(dir);
  for (const [name, value] of Object.entries(files)) {
    if (value === undefined) continue;
    if (name !== 'guides') { fs.writeFileSync(path.join(dir, name), typeof value === 'string' ? value : JSON.stringify(value, null, 2)); continue; }
    fs.mkdirSync(path.join(dir, 'guides'));
    for (const [page, text] of Object.entries(value)) fs.writeFileSync(path.join(dir, 'guides', page), text);
  }
  return dir;
}

// commercial package 1: a clear and a reconcile say which attempt the look was about, as review show prints it. The tests'
// run() adds the one that is open now, as a person who just looked would; a test of an old look gives its own.
function withAttempt(outbox, args) {
  if (!['clear', 'reconcile'].includes(args[0]) || args.includes('--attempt')) return args;
  let r = null;
  try { r = outbox.delivery(outbox.get(args[1]))[args[0] === 'clear' ? 'reply' : args[args.indexOf('--message') + 1]]; } catch { /* no such draft */ }
  return r && !['sent', 'refused', 'missing'].includes(r.state) ? [...args, '--attempt', String(r.attempt)] : args;
}

module.exports = {
  withAttempt, fakePoster, charterRoot, answerWith, streamOf, fakeRunClaude, REPLY, InjectingReceiver, messageBody, silentLogger, fakeAdapters, LOOKUPS, companyFolder };
