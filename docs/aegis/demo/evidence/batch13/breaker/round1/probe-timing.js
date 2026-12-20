'use strict';
// Times shapeFaults on one hostile input, named by argv[2] with size argv[3]; run each in its own process with a timeout.
const path = require('node:path');
const shape = require('<repo>/scripts/demo/shape-check.js');
const [kind, nArg] = process.argv.slice(2);
const n = Number(nArg);
const sp = (k) => ' '.repeat(k);
const make = {
  // CLOSING_HEADING's tail: four [ \t]* groups split by optional marks, then a failing end
  closingSpaces: () => `Mode: Engineer answer\n## Human-run and read-back${sp(n)}x\n`,
  closingTabsStars: () => `Mode: Engineer answer\n## Human-run and read-back${' *'.repeat(n / 2)}x\n`,
  // MODE_LINE tail on the first line
  modeSpaces: () => `Mode: Fix card${sp(n)}x\n## Fix\n**What's wrong:** x.\n`,
  // a closing-part label then a run of stars and spaces
  runsItStars: () => `Mode: Engineer answer\n## Human-run and read-back\n- Runs it${'*'.repeat(n)}\n`,
  // a label line of n stars then a non-label
  labelStars: () => `Mode: Fix card\n## Fix\n${'*'.repeat(n)}x\n`,
  bigCard: () => `Mode: Fix card\n## Fix\n**What's wrong:** ${'word '.repeat(n / 5)}\n`,
  manyQuestions: () => `Mode: Ask first\n${'?'.repeat(n)}`,
  manyLines: () => `Mode: Fix card\n## Fix\n${'1. a\n'.repeat(n / 5)}`,
  askNoMode: () => `${'Which one is it. '.repeat(n / 17)}?`,
  sentences: () => `Mode: Ask first\n${'a. '.repeat(n / 3)}`,
  dots: () => `Mode: Ask first\n${'.'.repeat(n)}`,
  modeLtSpaces: () => `Mode: Fix card${'\t'.repeat(n)}x`,
  assumed: () => `Mode: Fix card\n## Fix\nAssumed setup${sp(n)}x\n`,
  noChange: () => `Mode: Engineer answer\n## Human-run and read-back\n${'*'.repeat(n)}No change\n`,
};
const text = make[kind]();
const t0 = process.hrtime.bigint();
const f = shape.shapeFaults(text);
const ms = Number(process.hrtime.bigint() - t0) / 1e6;
console.log(JSON.stringify({ kind, n, bytes: Buffer.byteLength(text), ms: Math.round(ms), faults: f.map((x) => x.id) }));
