'use strict';
// Round 2 timing: one hostile input per process (argv[2] kind, argv[3] size in characters), timed through shapeFaults,
// or through recoverTurn / shapeDirForms where named.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const shape = require('<repo>/scripts/demo/shape-check.js');
const [kind, nArg] = process.argv.slice(2);
const n = Number(nArg);
const r = (s, k) => s.repeat(Math.max(1, Math.floor(k)));
const E = 'Mode: Engineer answer\n## Engineer answer\n**Evidence read:** none.\n';
const make = {
  closingSpaces: () => `${E}## Human-run and read-back${r(' ', n)}x\n`,
  closingSpStarSp: () => `${E}## Human-run and read-back${r(' ', n / 3)}${r('*', n / 3)}${r(' ', n / 3)}x\n`,
  closingStarSpStar: () => `${E}## Human-run and read-back ${r('* ', n / 2)}x\n`,
  closingColon: () => `${E}## Human-run and read-back${r(' ', n / 4)}${r('*', n / 4)}:${r(' ', n / 4)}${r('*', n / 4)}x\n`,
  closingPrefix: () => `${E}##${r(' ', n / 2)}${r('*', n / 2)}x\n`,
  modeSpaces: () => `Mode: Fix card${r(' ', n)}x\n`,
  modeSpStarSp: () => `Mode: Fix card${r(' ', n / 3)}**${r(' ', n / 3)}.${r(' ', n / 3)}x\n`,
  modeColonSp: () => `Mode:${r(' ', n / 2)}**${r(' ', n / 2)}x\n`,
  modePrefix: () => `${r('> ', n / 2)}x\n`,
  manyFixHeadings: () => r('## Fix\n', n / 7),
  manyCards: () => `Mode: Fix card\n${r("## Fix\n**What's wrong:** a b c.\n**Do this:**\n1. a\n", n / 50)}`,
  manySections: () => `Mode: Engineer answer\n${r('## Engineer answer\n## Incident answer\n', n / 38)}`,
  manyClosingHeadings: () => `${E}${r('## Human-run and read-back\n', n / 27)}`,
  manyFences: () => `${E}## Human-run and read-back\n${r('```\n~~~~\n', n / 9)}`,
  manyShortLines: () => `${E}${r('a\n', n / 2)}`,
  valueManyLabels: () => `${E}## Human-run and read-back\n- Runs it: ${r('Verify: ', n / 8)}\n`,
  valueStars: () => `${E}## Human-run and read-back\n- Runs it: x${r(' Verify', n / 7)}${r('*', 10)}\n`,
  nextPartStars: () => `${E}## Human-run and read-back\n- Runs it: ab Verify${r('*', n / 2)}${r(' ', n / 2)}x\n`,
  closingLines: () => `${E}## Human-run and read-back\n${r('- Runs it: -. Confirms first: -. Verify: -.\n', n / 44)}`,
  askMarks: () => `Mode: Ask first\n${r('？?', n / 2)}`,
  firstLineSpaces: () => `${r(' ', n)}\nMode: Fix card\n`,
  bigStep: () => `Mode: Fix card\n## Fix\n**Do this:**\n${r('1. word word word\n', n / 18)}`,
};
let text = null;
let t0;
let res;
if (kind === 'recover256') {
  // a state file whose last is a 256 KB hostile answer, read back by recoverTurn as a launcher does
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'aegis-b13-breaker-rec-'));
  const file = path.join(dir, 'state.json');
  const last = `${E}## Human-run and read-back${' '.repeat(256 * 1024 - 120)}x\n`.slice(0, 256 * 1024);
  shape.writeShapeState(file, { key: 'prompt:p', sends: 2, faults: [], first_stop_at: Date.now(), last });
  t0 = process.hrtime.bigint();
  const rec = shape.recoverTurn({ file });
  res = { bytes: last.length, left: rec && rec.shape.left };
  fs.rmSync(dir, { recursive: true, force: true });
} else if (kind === 'dirForms') {
  t0 = process.hrtime.bigint();
  for (let i = 0; i < 1000; i += 1) shape.shapeDirForms(path.join(os.tmpdir(), 'aegis-shape-x', 'state.json'));
  res = { calls: 1000 };
} else {
  text = make[kind]();
  t0 = process.hrtime.bigint();
  res = { bytes: Buffer.byteLength(text), faults: shape.shapeFaults(text).map((f) => f.id) };
}
const ms = Number(process.hrtime.bigint() - t0) / 1e6;
console.log(JSON.stringify({ kind, n, ms: Math.round(ms), ...res }));
