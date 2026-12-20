#!/usr/bin/env node
'use strict';
// fake-cli.js: a stand-in for the claude CLI in replay.test.js. It runs no model and opens no socket. It starts the MCP
// server its --mcp-config names, as the real CLI does, makes the calls its plan lists through that server (so the server
// writes the audit), and prints the stream-json events of those calls and an answer.
//
// Its own option comes first: --fake-config <file.json>, as
//   { "log": <file>, "cost": <US dollars a session reports, default 0.01>,
//     "plans": [{ "match": <substring of the prompt>, "claude_md_includes": <substring of the CLAUDE.md in its folder>,
//                 "calls": [{ "tool", "arguments", "refused": bool }], "usage_limit": bool, "no_server": bool,
//                 "hide_tool": <a tool name> }] }
// The first plan whose match (and claude_md_includes, when given) holds is used; none: no call. A refused call is shown
// in the stream with an error result and never reaches the server, as a call the CLI's permissions refuse. usage_limit:
// the session ends in an error at no cost with no call. no_server: the server is never started and the init event shows
// it failed. hide_tool: the init event leaves that tool out. The init event lists Read, Grep, Glob and the server's tools. Each run appends one log line: its folder, the files in it, the
// arguments without the prompt, the prompt and the sorted names of its environment.

const childProcess = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');
const readline = require('node:readline');

const args = process.argv.slice(2);
const config = JSON.parse(fs.readFileSync(args[1], 'utf8'));
args.splice(0, 2);
const valueAfter = (flag) => { const i = args.indexOf(flag); return i === -1 ? null : args[i + 1]; };
const prompt = valueAfter('-p') || '';
const model = valueAfter('--model');
const files = [];
const walk = (d, rel = '') => { for (const e of fs.readdirSync(d, { withFileTypes: true })) { if (e.isDirectory()) walk(path.join(d, e.name), path.join(rel, e.name)); else files.push(path.join(rel, e.name).split(path.sep).join('/')); } };
walk(process.cwd());
if (config.log) fs.appendFileSync(config.log, `${JSON.stringify({ cwd: process.cwd(), files: files.sort(), args: args.filter((a) => a !== prompt), prompt, env: Object.keys(process.env).sort() })}\n`);

let claudeMd = '';
try { claudeMd = fs.readFileSync('CLAUDE.md', 'utf8'); } catch { /* none */ }
const plan = (config.plans || []).find((p) => prompt.includes(p.match) && (!p.claude_md_includes || claudeMd.includes(p.claude_md_includes))) || {};
const emit = (ev) => process.stdout.write(`${JSON.stringify(ev)}\n`);
const sessionId = 'fake-session';
const [serverName, server] = Object.entries(JSON.parse(valueAfter('--mcp-config')).mcpServers)[0];

async function main() {
  const init = (tools, status) => emit({ type: 'system', subtype: 'init', session_id: sessionId, model, cwd: process.cwd(), tools, mcp_servers: [{ name: serverName, status }] });
  if (plan.no_server) init(['Read', 'Grep', 'Glob'], 'failed');
  if (plan.usage_limit) {
    init([], 'connected');
    emit({ type: 'result', subtype: 'success', is_error: true, result: 'Claude AI usage limit reached', num_turns: 1, session_id: sessionId, total_cost_usd: 0 });
    process.exitCode = 1;
    return;
  }
  if (plan.no_server) return say();
  const child = childProcess.spawn(server.command, server.args, { stdio: ['pipe', 'pipe', 'inherit'] });
  const waiting = new Map();
  readline.createInterface({ input: child.stdout }).on('line', (line) => { const m = JSON.parse(line); if (waiting.has(m.id)) waiting.get(m.id)(m); });
  let nextId = 0;
  const ask = (method, params) => new Promise((resolve) => { nextId += 1; waiting.set(nextId, resolve); child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', id: nextId, method, params })}\n`); });
  await ask('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'fake-cli', version: '0' } });
  child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' })}\n`);
  const listed = (await ask('tools/list', {})).result.tools.map((x) => x.name).filter((n) => n !== plan.hide_tool);
  init(['Read', 'Grep', 'Glob', ...listed.map((n) => `mcp__${serverName}__${n}`)], 'connected');
  let i = 0;
  for (const c of plan.calls || []) {
    i += 1;
    const id = `toolu_fake_${i}`;
    emit({ type: 'assistant', session_id: sessionId, parent_tool_use_id: null, message: { content: [{ type: 'tool_use', id, name: `mcp__${serverName}__${c.tool}`, input: c.arguments }] } });
    const res = c.refused ? { isError: true, content: [{ type: 'text', text: 'permission denied' }] } : (await ask('tools/call', { name: c.tool, arguments: c.arguments })).result;
    emit({ type: 'user', session_id: sessionId, parent_tool_use_id: null, message: { content: [{ type: 'tool_result', tool_use_id: id, is_error: Boolean(res.isError), content: res.content }] } });
  }
  child.stdin.end();
  await new Promise((resolve) => child.on('close', resolve));
  say(i);
}

function say(i = 0) {
  const answer = 'Mode: Fix card\nNothing was changed: this is advice only, and the administrator runs every step.';
  emit({ type: 'assistant', session_id: sessionId, parent_tool_use_id: null, message: { content: [{ type: 'text', text: answer }] } });
  emit({ type: 'result', subtype: 'success', is_error: false, result: answer, num_turns: i + 1, session_id: sessionId, total_cost_usd: config.cost === undefined ? 0.01 : config.cost });
}

main();
