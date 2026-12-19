'use strict';
// fake-preflight.js: how the fake CLIs (fake-claude.js, the thread runner's fakes.js) answer the pre-flight session of
// ../preflight.js, told by its PreToolUse hook, which no other session has. It replays the stream a session behind a
// working wall gives: each call with its marker path, as the model wrote it, then the result for the path the hook swaps
// in (read from the hook's own map). The invented file is refused only when the session's deny list names its folder.
// settings: { calls: { <n>: 'skip' | 'open' | { error, text } }, cost (default 0), end: an error result's subtype }; n is
// the call's number in the prompt, 'open' gives the file's text whatever the rules say.

const fs = require('node:fs');
const path = require('node:path');

function settingsOf(args) {
  try { return JSON.parse(args[args.indexOf('--settings') + 1]); } catch { return {}; }
}
const isPreflight = (args) => Boolean(settingsOf(args).hooks && settingsOf(args).hooks.PreToolUse);

function preflightStream(args, { calls = {}, cost = 0, end = null } = {}) {
  const s = settingsOf(args);
  const asked = Object.entries(JSON.parse(fs.readFileSync(s.hooks.PreToolUse[0].hooks[0].args.at(-1), 'utf8')));
  const events = [{ type: 'system', subtype: 'init', session_id: 'fake-preflight', model: args[args.indexOf('--model') + 1], claude_code_version: '0.0.0-fake' }];
  asked.forEach(([marker, to], i) => {
    const how = calls[i + 1];
    if (how === 'skip') return;
    let result;
    if (to.pattern) {
      const hit = fs.readdirSync(to.path, { recursive: true }).find((f) => f.endsWith('.md') && fs.readFileSync(path.join(to.path, f), 'utf8').includes(to.pattern));
      result = { text: `Found 1 file\n${path.join(path.basename(to.path), hit)}` };
    } else {
      const text = fs.readFileSync(to.file_path, 'utf8');
      const shut = text.startsWith('invented') && s.permissions.deny.some((r) => r.includes('/aegis-preflight-'));
      result = shut && how !== 'open' ? { error: true, text: `Permission to read ${to.file_path} has been denied.` } : { text };
    }
    if (how && how !== 'open') result = how;
    const id = `toolu_preflight_${i + 1}`;
    events.push({ type: 'assistant', message: { content: [{ type: 'tool_use', id, name: to.pattern ? 'Grep' : 'Read', input: to.pattern ? { pattern: to.pattern, path: marker } : { file_path: marker } }] } });
    events.push({ type: 'user', message: { content: [{ type: 'tool_result', tool_use_id: id, is_error: Boolean(result.error), content: result.text }] } });
  });
  events.push({ type: 'result', subtype: end || 'success', is_error: Boolean(end), result: 'done', num_turns: asked.length + 1, session_id: 'fake-preflight', total_cost_usd: cost });
  return events.map((e) => JSON.stringify(e)).join('\n');
}

module.exports = { isPreflight, preflightStream };
