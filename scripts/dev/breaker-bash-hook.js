#!/usr/bin/env node
'use strict';
// breaker-bash-hook.js: the breaker worker's PreToolUse hook on Bash (batch 14, task 5). The breaker has read-only
// tools plus the test runner, and a subagent's `tools` list cannot narrow Bash to one command
// (code.claude.com/docs/en/sub-agents.md: a specifier in disallowedTools still removes the whole tool), so this hook
// lets through only `node --test` on test files and refuses everything else with exit 2, which blocks the call.
// Allowed: an optional `TMPDIR=<path under /tmp or /private/tmp>` first, then `node --test`, then flags from a short list
// and relative paths ending in .test.js (a glob is fine). Refused: any character a shell gives meaning to beyond words and quotes (operators,
// expansion, redirection), any other program, and a path that is not a test file (node --test runs a plain script
// as a program, which could start a session). Reads the hook input from stdin; writes nothing; an input it cannot
// read is refused (fail closed).

const SAFE = /^[\w./*@=,' "-]+$/;
// --test-reporter takes only the built-in names: node imports any other value as a module and runs its top level.
const FLAGS = /^--(test-name-pattern|test-skip-pattern|test-concurrency|test-timeout)=.+$|^--test-reporter=(spec|tap|dot|junit|lcov)$|^--test-only$/;
// A test path is relative to the repository: no leading / (SAFE already keeps out ~, : and \, so no C: or ~/).
const TEST_FILE = /^[\w.*@-][\w./*@-]*\.test\.(c|m)?js$/;
// TMPDIR is /tmp or /private/tmp or a path under them (with no .. segment, checked in allowed), never the repository.
const ENV = /^TMPDIR=\/(private\/)?tmp(\/[\w./-]*)?$/;

// Splits a command into words the way a shell would for these characters: whitespace separates, quotes group,
// nothing expands. Null when a character falls outside SAFE or a quote is left open.
function words(command) {
  if (typeof command !== 'string' || command.length > 2000 || !SAFE.test(command)) return null;
  const out = [];
  let word = null;
  let used = 0;
  for (const m of command.matchAll(/'([^']*)'|"([^"]*)"|[^\s'"]+|\s+/g)) {
    used += m[0].length;
    if (/^\s+$/.test(m[0])) { if (word !== null) out.push(word); word = null; continue; }
    word = (word ?? '') + (m[1] ?? m[2] ?? m[0]);
  }
  if (used !== command.length) return null;
  if (word !== null) out.push(word);
  return out;
}

function allowed(command) {
  const w = words(command);
  if (!w) return false;
  let i = 0;
  if (w[i] !== undefined && ENV.test(w[i]) && !w[i].split('/').includes('..')) i += 1;
  if (w[i] !== 'node' || w[i + 1] !== '--test') return false;
  for (const a of w.slice(i + 2)) {
    if (FLAGS.test(a)) continue;
    if (a.startsWith('-') || !TEST_FILE.test(a) || a.split('/').includes('..')) return false;
  }
  return true;
}

function decide(input) {
  let data;
  try { data = JSON.parse(input); } catch { return { code: 2, message: 'breaker-bash-hook: the hook input is not JSON, so the call is refused' }; }
  if (!data || data.tool_name !== 'Bash') return { code: 0, message: '' };
  if (allowed(data.tool_input && data.tool_input.command)) return { code: 0, message: '' };
  return { code: 2, message: 'breaker-bash-hook: the breaker may run only `node --test` on .test.js files (optionally after TMPDIR=<a path under /tmp or /private/tmp>), with no shell operators; report the input instead, and the boss turns it into a test' };
}

if (require.main === module) {
  let input = '';
  process.stdin.setEncoding('utf8');
  process.stdin.on('data', (d) => { input += d; });
  process.stdin.on('end', () => {
    const { code, message } = decide(input);
    if (message) process.stderr.write(`${message}\n`);
    process.exit(code);
  });
}

module.exports = { allowed, decide, words };
