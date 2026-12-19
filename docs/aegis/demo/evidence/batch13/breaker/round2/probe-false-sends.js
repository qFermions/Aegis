'use strict';
// Q3: first lines MODE_LINE (the desk's and judged mode reader) accepts that mode-not-named sends back, on a right answer.
// Then the same count on the saved real answers of the batch 12 and 12d judged dev runs (first and follow-up answers).
const fs = require('node:fs');
const path = require('node:path');
const REPO = '<repo>';
const shape = require(path.join(REPO, 'scripts/demo/shape-check.js'));
const expert = require(path.join(REPO, 'scripts/demo/expert-rules.js'));
const { MODE_LINE } = require(path.join(REPO, 'scripts/demo/answer.js'));
const right = fs.readFileSync(path.join(REPO, 'scripts/demo/fixtures/batch13/card-right.md'), 'utf8');
const body = right.replace(/^Mode: Fix card\n/, '');
const ids = (a) => shape.shapeFaults(a).map((f) => f.id);
console.log(`control, the fixture as written: ${JSON.stringify(ids(right))}; modeRow ${expert.modeRow(right).verdict}`);
const forms = ['**Mode:** Fix card', '**Mode**: Fix card', 'Mode: **Fix card**', '**Mode: Fix card**', 'Mode: Fix card.', 'Mode: Fix card**', 'mode: fix card', 'MODE: FIX CARD', 'Mode : Fix card',
  'Mode:Fix card', 'Mode:\tFix card', 'Mode:  Fix card', ' Mode: Fix card', '\tMode: Fix card', '> Mode: Fix card', '>Mode: Fix card', '﻿Mode: Fix card', ' Mode: Fix card', ' Mode: Fix card',
  'Mode: Fix card .', 'Mode: Fix card \t', 'Mode: Fix card   ', '\nMode: Fix card', '   \nMode: Fix card', '​Mode: Fix card', 'Mode: Fix card ', 'Mode：Fix card', 'Mode: Fix Card', '*Mode:* Fix card', '__Mode:__ Fix card', '`Mode: Fix card`'];
const rows = [];
for (const f of forms) {
  const a = `${f}\n${body}`;
  const reader = MODE_LINE.test(a.split('\n').find((l) => l.trim() !== '') || '') ? 'accepts' : 'refuses';
  const sent = ids(a).includes('mode-not-named') ? 'SENT BACK' : 'not sent';
  rows.push(`${JSON.stringify(f).padEnd(26)} mode reader ${reader}; modeRow ${expert.modeRow(a).verdict}; shape check: ${sent} ${JSON.stringify(ids(a))}${reader === 'accepts' && sent === 'SENT BACK' ? '   <== FALSE SEND' : ''}`);
}
console.log(rows.join('\n'));

// the saved real answers
for (const f of ['docs/aegis/demo/evidence/batch12d/judged-dev-run/results.json', 'docs/aegis/demo/evidence/batch12/judged-dev-run/results.json']) {
  const j = JSON.parse(fs.readFileSync(path.join(REPO, f), 'utf8'));
  const tally = { first: { n: 0, notNamed: 0, readerAccepts: 0, examples: [] }, follow: { n: 0, notNamed: 0, readerAccepts: 0, examples: [] } };
  for (const c of j.cases) {
    for (const [k, a] of [['first', c.sut && c.sut.answer], ['follow', c.sut && c.sut.follow_up_answer]]) {
      if (typeof a !== 'string') continue;
      const t = tally[k];
      t.n += 1;
      if (!ids(a).includes('mode-not-named')) continue;
      t.notNamed += 1;
      const first = a.split(/\r?\n/).find((l) => l.trim() !== '') || '';
      if (MODE_LINE.test(first)) t.readerAccepts += 1;
      if (t.examples.length < 6) t.examples.push(`${c.id}: ${JSON.stringify(first.slice(0, 60))}`);
    }
  }
  console.log(`\n${f.replace('docs/aegis/demo/evidence/', '')}`);
  for (const [k, t] of Object.entries(tally)) console.log(`  ${k} answers ${t.n}: mode-not-named ${t.notNamed} (of which the mode reader accepts ${t.readerAccepts})\n    ${t.examples.join('\n    ')}`);
}
