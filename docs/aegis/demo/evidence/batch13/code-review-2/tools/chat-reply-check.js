'use strict';
// chat-reply-check.js <base dir holding scripts/> <chat-pty states.json>: batch 13, code review 2, finding 1. Reads the
// last answer the real chat's hook saw (chat-pty.py's states.json) and prints its shape faults with the shape check of a
// base commit and with the head's, and its first line's start. The answer's body is not printed.
const fs = require('node:fs');
const path = require('node:path');

const repo = path.resolve(__dirname, '..', '..', '..', '..', '..', '..', '..');
const [baseDir, statesFile] = process.argv.slice(2);
const states = JSON.parse(fs.readFileSync(statesFile, 'utf8'));
const last = states[states.length - 1].state;
const ids = (dir) => require(path.join(dir, 'scripts/demo/shape-check.js')).shapeFaults(last.last).map((f) => f.id);
console.log(`hook state: sends ${last.sends}, faults at each check ${JSON.stringify(last.faults)}`);
console.log(`first line starts: ${JSON.stringify(last.last.split('\n')[0].slice(0, 24))}`);
console.log(`faults with the base's shape check: ${JSON.stringify(ids(path.resolve(baseDir)))}`);
console.log(`faults with the head's shape check: ${JSON.stringify(ids(repo))}`);
