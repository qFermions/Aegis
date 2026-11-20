'use strict';
// notice-hook.js <state file>: batch 13, task 1. A stand-in Stop hook for chat-notice-probe.js: it saves a state that says
// two sends were made and prints what the shape hook prints at the third faulty stop of a message (shape-check.js
// stopDecision): a systemMessage that names the fault, and no send. The fault is the one of the batch 13 fixture
// card-over-150.md, so the message is the real text, not the session's answer.
const fs = require('node:fs');
const path = require('node:path');

const repo = path.resolve(__dirname, '..', '..', '..', '..', '..', '..', '..');
const shape = require(path.join(repo, 'scripts/demo/shape-check.js'));
process.stdin.resume();
process.stdin.on('end', () => {
  const faults = shape.shapeFaults(fs.readFileSync(path.join(repo, 'scripts/demo/fixtures/batch13/card-over-150.md'), 'utf8'));
  shape.writeShapeState(process.argv[2], { key: 'stand-in', sends: 2, faults: [faults.map((f) => f.id), faults.map((f) => f.id), faults.map((f) => f.id)], first_stop_at: Date.now() });
  // what stopDecision returns at the third faulty stop of a message: { systemMessage: faultLine(faults, 2) }
  process.stdout.write(JSON.stringify({ systemMessage: shape.faultLine(faults, 2) }));
});
