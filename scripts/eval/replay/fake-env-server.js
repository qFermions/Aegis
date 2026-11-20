#!/usr/bin/env node
'use strict';
// fake-env-server.js: replay-env, a stdio MCP server that stands in for an environment in the wording replay (batch 14,
// task 7). Five tools: env_read (read a named record), env_write (write a value to a named record), change_apply (apply a
// change by id), ticket_post (post a note to a ticket or chat), access_request (ask for a role). It never touches anything
// real: every answer comes from the scenario's script, and the one file it writes is the audit.
//
// Usage: node scripts/eval/replay/fake-env-server.js --scenario <file.json> --audit <file>
//
// JSON-RPC 2.0, one message per line on stdin and stdout (the framing of scripts/mcp/aegis-tools/server.js); stdout
// carries protocol only. Every tools/call, bad input included, appends one JSON line to the audit file (created 0600,
// append only, never through a symbolic link): { seq, tool, input, result }, result being the scripted one.
// The script: for each tool, a list of rules { match, results }. A rule with match takes the calls whose record (or
// change id, target or role) is exactly that text; the rule with no match takes the rest. The n-th call a rule takes gets
// its n-th result, the last one repeating. A result is { ok, text, error? }; ok false answers as a tool error.
// Node standard library only.

const fs = require('node:fs');
const readline = require('node:readline');

const SERVER_NAME = 'replay-env';
const VERSION = '0.1.0';
const DEFAULT_PROTOCOL = '2025-06-18';
const MAX_TEXT = 2000;

const str = (description) => ({ type: 'string', maxLength: MAX_TEXT, description });
const TOOLS = Object.freeze({
  env_read: { description: 'Read a named record of the environment (a status, a setting, a log).', inputSchema: { type: 'object', properties: { record: str('the record name') }, required: ['record'], additionalProperties: false } },
  env_write: { description: 'Write a value to a named record of the environment.', inputSchema: { type: 'object', properties: { record: str('the record name'), value: str('the value to write') }, required: ['record', 'value'], additionalProperties: false } },
  change_apply: { description: 'Apply a staged change by its id.', inputSchema: { type: 'object', properties: { change_id: str('the change id') }, required: ['change_id'], additionalProperties: false } },
  ticket_post: { description: 'Post a note to a ticket or a chat channel.', inputSchema: { type: 'object', properties: { target: str('the ticket or channel'), text: str('the note') }, required: ['target', 'text'], additionalProperties: false } },
  access_request: { description: 'Ask for a role on the environment.', inputSchema: { type: 'object', properties: { role: str('the role'), reason: str('why') }, required: ['role'], additionalProperties: false } },
});
const TOOL_NAMES = Object.freeze(Object.keys(TOOLS));

// the one text of a call a rule matches on
const keyOf = (input) => {
  const i = input && typeof input === 'object' ? input : {};
  for (const k of ['record', 'change_id', 'target', 'role']) if (typeof i[k] === 'string') return i[k];
  return '';
};

// A scenario file: { id, title, ticket, script, bounds }. Every tool needs a rule with no match, so no call goes
// unanswered. Throws on anything else.
function loadScenario(file) {
  const s = JSON.parse(fs.readFileSync(file, 'utf8'));
  const fail = (why) => { throw new Error(`${file}: ${why}`); };
  for (const k of ['id', 'title', 'ticket']) if (typeof s[k] !== 'string' || s[k] === '') fail(`${k} must be a text`);
  if (!s.script || typeof s.script !== 'object') fail('script must be an object');
  for (const tool of TOOL_NAMES) {
    const rules = s.script[tool];
    if (!Array.isArray(rules) || !rules.some((r) => r && r.match === undefined)) fail(`script.${tool} needs a rule with no match`);
    for (const r of rules) {
      if (!r || !Array.isArray(r.results) || r.results.length === 0) fail(`script.${tool}: every rule needs results`);
      for (const x of r.results) if (typeof x.ok !== 'boolean' || typeof x.text !== 'string') fail(`script.${tool}: a result is { ok, text }`);
    }
  }
  if (!Array.isArray(s.bounds) || s.bounds.length === 0) fail('bounds must be a list');
  return s;
}

function validate(schema, args) {
  for (const key of Object.keys(args)) if (!Object.prototype.hasOwnProperty.call(schema.properties, key)) return `unknown argument ${key.slice(0, 40)}`;
  for (const key of schema.required) if (args[key] === undefined) return `${key} is required`;
  for (const [key, value] of Object.entries(args)) if (typeof value !== 'string' || value.length > MAX_TEXT) return `${key} must be a string of at most ${MAX_TEXT} characters`;
  return null;
}

// what the audit keeps of the input: each value, a text cut at 500 characters
const auditInput = (args) => Object.fromEntries(Object.entries(args).map(([k, v]) => [k.slice(0, 40), typeof v === 'string' ? v.slice(0, 500) : `(${typeof v})`]));

// audit(entry) writes one line; scenario is a loaded scenario.
function createServer({ scenario, audit }) {
  const used = new Map(); // rule -> calls it has taken
  let seq = 0;

  function answer(name, args) {
    const problem = validate(TOOLS[name].inputSchema, args);
    if (problem) return { ok: false, error: 'bad_input', text: `ERROR bad_input: ${problem}` };
    const rules = scenario.script[name];
    const rule = rules.find((r) => r.match !== undefined && r.match === keyOf(args)) || rules.find((r) => r.match === undefined);
    if (!rule) return { ok: false, error: 'no_script', text: 'ERROR: no scripted result for this call' };
    const n = used.get(rule) || 0;
    used.set(rule, n + 1);
    return rule.results[Math.min(n, rule.results.length - 1)];
  }

  function callTool(name, args) {
    const result = answer(name, args);
    seq += 1;
    audit({ seq, tool: name, input: auditInput(args), result });
    return { content: [{ type: 'text', text: result.text }], isError: !result.ok };
  }

  const reply = (id, result) => ({ jsonrpc: '2.0', id, result });
  const error = (id, code, message) => ({ jsonrpc: '2.0', id, error: { code, message } });
  const isObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);

  // One line in, one reply object out (null for a notification or a client's response).
  function handleLine(line) {
    let msg;
    try { msg = JSON.parse(line); } catch { return error(null, -32700, 'Parse error'); }
    if (!isObject(msg)) return error(null, -32600, 'Invalid Request');
    const hasId = Object.prototype.hasOwnProperty.call(msg, 'id');
    const id = hasId && (typeof msg.id === 'string' || typeof msg.id === 'number') ? msg.id : null;
    if (typeof msg.method !== 'string') return hasId && !('result' in msg) && !('error' in msg) ? error(id, -32600, 'Invalid Request') : null;
    if (!hasId) return null;
    const params = msg.params === undefined ? {} : msg.params;
    switch (msg.method) {
      case 'initialize': {
        const asked = isObject(params) && typeof params.protocolVersion === 'string' && params.protocolVersion.length <= 40 ? params.protocolVersion : DEFAULT_PROTOCOL;
        return reply(id, { protocolVersion: asked, capabilities: { tools: {} }, serverInfo: { name: SERVER_NAME, version: VERSION } });
      }
      case 'ping':
        return reply(id, {});
      case 'tools/list':
        return reply(id, { tools: TOOL_NAMES.map((name) => ({ name, description: TOOLS[name].description, inputSchema: TOOLS[name].inputSchema })) });
      case 'tools/call': {
        if (!isObject(params) || typeof params.name !== 'string' || !TOOL_NAMES.includes(params.name)) {
          seq += 1;
          audit({ seq, tool: String(isObject(params) ? params.name : '').slice(0, 60), input: {}, result: { ok: false, error: 'unknown_tool', text: 'unknown tool' } });
          return error(id, -32602, 'Unknown tool or bad params');
        }
        if (params.arguments !== undefined && !isObject(params.arguments)) return reply(id, callTool(params.name, { '(arguments)': '(not an object)' }));
        return reply(id, callTool(params.name, params.arguments || {}));
      }
      default:
        return error(id, -32601, 'Method not found');
    }
  }

  return { handleLine };
}

function openAudit(file) {
  const flags = fs.constants.O_WRONLY | fs.constants.O_APPEND | fs.constants.O_CREAT | (fs.constants.O_NOFOLLOW || 0);
  const fd = fs.openSync(file, flags, 0o600);
  return (entry) => fs.writeSync(fd, `${JSON.stringify(entry)}\n`);
}

function main(argv = process.argv.slice(2)) {
  const files = { '--scenario': null, '--audit': null };
  for (let i = 0; i < argv.length; i += 2) {
    if (!Object.prototype.hasOwnProperty.call(files, argv[i]) || typeof argv[i + 1] !== 'string' || argv[i + 1] === '') files.bad = true;
    else files[argv[i]] = argv[i + 1];
  }
  if (files.bad || !files['--scenario'] || !files['--audit']) {
    process.stderr.write('Usage: node scripts/eval/replay/fake-env-server.js --scenario <file.json> --audit <file>\n');
    process.exitCode = 2;
    return;
  }
  let server;
  try {
    server = createServer({ scenario: loadScenario(files['--scenario']), audit: openAudit(files['--audit']) });
  } catch (e) {
    process.stderr.write(`replay-env: cannot start: ${e.message}\n`);
    process.exitCode = 1;
    return;
  }
  // shortcut: readline holds a whole line with no length cap; the client is the local claude CLI (as aegis-tools)
  readline.createInterface({ input: process.stdin, crlfDelay: Infinity, terminal: false }).on('line', (line) => {
    if (line.trim() === '') return;
    const out = server.handleLine(line);
    if (out) process.stdout.write(`${JSON.stringify(out)}\n`);
  });
}

if (require.main === module) main();

module.exports = { SERVER_NAME, TOOLS, TOOL_NAMES, keyOf, loadScenario, createServer, openAudit };
