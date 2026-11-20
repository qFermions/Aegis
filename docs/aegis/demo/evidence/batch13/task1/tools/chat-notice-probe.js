'use strict';
// chat-notice-probe.js: batch 13, task 1. Starts claude with the chat's own arguments (aegis-chat.js chatArgs, the tools
// off), except that its Stop hook is a stand-in (notice-hook.js) that answers as the shape hook does at the third faulty
// stop of a message: no send, and the fault named in a systemMessage. Run under chat-pty.py (CHAT_PTY_SCRIPT), it shows
// what a person in the chat sees when a fault is still there after two sends. The terminal is handed to claude.
const childProcess = require('node:child_process');
const path = require('node:path');

const repo = path.resolve(__dirname, '..', '..', '..', '..', '..', '..', '..');
const { chatArgs } = require(path.join(repo, 'scripts/aegis-chat.js'));
const { sessionEnv, ASKS_DIR, homeOf } = require(path.join(repo, 'scripts/ask-aegis.js'));
const shape = require(path.join(repo, 'scripts/demo/shape-check.js'));

const stateFile = shape.newShapeFile();
const args = chatArgs(null, path.join(homeOf(process.env), ASKS_DIR), null, null, { tools: false, shapeFile: stateFile });
const at = args.indexOf('--settings') + 1;
const settings = JSON.parse(args[at]);
settings.hooks.Stop[0].hooks[0].args = [path.join(__dirname, 'notice-hook.js'), stateFile];
args[at] = JSON.stringify(settings);
const child = childProcess.spawn('claude', args, { cwd: repo, env: sessionEnv(process.env), stdio: 'inherit' });
child.on('exit', (code) => { shape.dropShapeFile(stateFile); process.exit(code === null ? 1 : code); });
process.on('SIGTERM', () => child.kill('SIGTERM'));
