'use strict';
// contract.js: SKELETON for the red run of batch 16, task 18. The reused checks are routed; every new check is a stub, and
// (d) is replyProblems' own reading-claims verdict, the wrong implementation decision 3 names. Replaced by the real module.

const { replyProblems } = require('../../../scripts/demo/senior-rules.js');

const LETTERS = [
  ['a', /^\d+ words, more than \d+$/],
  ['b', /^it has (?:a heading|a list|bold text)$/],
  ['d', /^it names a check Aegis did not run in this session|^it says Aegis checked something with no matching call/],
  ['e', /^promises a time the ticket did not set/],
];

function replyChecks(reply, { asked = '', setup = '', toolCalls = [], ids = null } = {}) {
  const out = { a: [], b: [], c: [], d: [], e: [], other: [] };
  for (const p of replyProblems(reply, { ticket: asked, setup, ids, toolCalls })) {
    const hit = LETTERS.find(([, re]) => re.test(p));
    out[hit ? hit[0] : 'other'].push(p);
  }
  return out;
}

const itNoteOf = () => ({ present: false, text: '' });
const itNoteChecks = () => ({ f: [] });
const outboxChecks = () => ({ g: [] });
const SLACK_REQUEST = '';

module.exports = { replyChecks, itNoteOf, itNoteChecks, outboxChecks, SLACK_REQUEST };
