#!/usr/bin/env node
'use strict';
// shape-hook.js <state file> [--ticket] [--reply <turn folder>]: the Stop hook of every sealed Aegis session (batch 13,
// task 1). The CLI runs it when the session's answer is finished, with the Stop event as JSON on stdin (code.claude.com/docs/en/hooks, Stop: session_id,
// prompt_id, last_assistant_message). It reads the answer for the six shape faults (shape-check.js); a faulty answer
// goes back to the same session with the exact fault ({"hookSpecificOutput":{"hookEventName":"Stop","additionalContext":...}}
// on stdout, which continues the turn), at most twice per prompt, counted in the state file the launcher named, which only
// this hook writes and no session may read.
// It fails open: unreadable or oversized input, a state file it cannot read or write, and any error exit 1, which the CLI
// takes as a non-blocking error, so the stop goes ahead; a send is printed only after its count is saved. The launcher
// names any fault still in the answer in its first line, whatever happened here. The answer is data: it is never echoed,
// never run, never used as a path.
// --reply (batch 16, task 22): a Slack session's hook also holds the answer to the reply contract
// (apps/slack/src/send-back.js), with what the app put in the turn's folder. With a folder it cannot read, or whose stream
// does not come to hold the finished answer, only those checks are skipped: an answer with a fault of its own shape is
// still sent back (breaker HW9), and one with none is an error as above, since nobody held its reply to the contract.

const path = require('node:path');
const fs = require('node:fs');
const { stopDecision, readShapeState, writeShapeState, MAX_INPUT_BYTES } = require('./shape-check.js');

function failOpen(why) {
  process.stderr.write(`aegis shape check: ${why}; the answer was not checked and the stop goes ahead.\n`);
  process.exitCode = 1;
}

function decide(file, raw) {
  let input;
  try { input = JSON.parse(raw); } catch { return failOpen('input not readable'); }
  if (!input || typeof input !== 'object' || input.hook_event_name !== 'Stop') return failOpen('input not a Stop event');
  let prev = null;
  if (fs.existsSync(file)) {
    prev = readShapeState(file);
    if (!prev) return failOpen('state not readable');
  }
  const now = Date.now();
  const slack = replyDir ? require('../../apps/slack/src/send-back.js') : null;
  // each answer read so far with where it ends in the session's stream, this one last; the app may still be writing it
  const answer = input.last_assistant_message;
  const reads = prev && prev.reads ? prev.reads : [];
  let replyFaults = [];
  let unchecked = false;
  if (slack) {
    try {
      reads.push({ answer, end: slack.awaitAnswer(replyDir, answer, reads.length ? reads.at(-1).end : 0) });
      replyFaults = slack.replyFaults(answer, slack.readGiven(replyDir));
    } catch { unchecked = true; }
  }
  const { state, output } = stopDecision(input, prev, now, { ticket, replyFaults });
  if (unchecked && !output) return failOpen('check failed');
  writeShapeState(file, slack ? { ...state, reads } : state);
  if (output) process.stdout.write(JSON.stringify(output));
  return undefined;
}

const file = process.argv[2];
// the flags after the state file, by name. --ticket: every answer of the session answers a ticket (ask-aegis, the desk, the
// judged runner), so one with no mode line is mode-not-named; the chat's hook has none (code review 3, finding 5)
const flags = process.argv.slice(3);
const ticket = flags.includes('--ticket');
const replyDir = flags.includes('--reply') ? flags[flags.indexOf('--reply') + 1] : null;
if (!file || !path.isAbsolute(file)) failOpen('no state file');
else {
  const chunks = [];
  let size = 0;
  process.stdin.on('data', (d) => {
    size += d.length;
    if (size <= MAX_INPUT_BYTES) chunks.push(d);
  });
  process.stdin.on('error', () => failOpen('input not readable'));
  process.stdin.on('end', () => {
    if (size > MAX_INPUT_BYTES) return failOpen('input too large');
    try { return decide(file, Buffer.concat(chunks).toString('utf8')); } catch { return failOpen('check failed'); }
  });
}
