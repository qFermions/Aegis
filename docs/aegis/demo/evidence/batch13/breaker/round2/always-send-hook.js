'use strict';
// Stand-in Stop hook: always continues the turn the way shape-hook.js sends (additionalContext), and logs what the CLI
// gave it, to find the real CLI's own cap on continuations and whether prompt_id stays the same across them.
const fs = require('node:fs');
const log = process.argv[2];
let raw = '';
process.stdin.on('data', (d) => { raw += d; });
process.stdin.on('end', () => {
  let e = {};
  try { e = JSON.parse(raw); } catch { /* logged as empty */ }
  fs.appendFileSync(log, `${JSON.stringify({ at: Date.now(), prompt_id: e.prompt_id, session_id: e.session_id, stop_hook_active: e.stop_hook_active, last: String(e.last_assistant_message || '').slice(0, 40) })}\n`);
  process.stdout.write(JSON.stringify({ hookSpecificOutput: { hookEventName: 'Stop', additionalContext: 'Reply with the single word OK again, and nothing else.' } }));
});
