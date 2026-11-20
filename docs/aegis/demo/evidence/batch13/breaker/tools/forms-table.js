'use strict';
// forms-table.js: batch 13, the breaker's F1. A table of heading and mode-line forms, accepted or refused by the pattern
// before the fix (kept here as written then) and by the one now in the code. Every row must agree; the exhaustive
// comparison over short forms is in scripts/demo/shape-timing.test.js.
const path = require('node:path');

const repo = path.resolve(__dirname, '..', '..', '..', '..', '..', '..', '..');
const { MODE_LINE } = require(path.join(repo, 'scripts/demo/answer.js'));
const { CLOSING_HEADING } = require(path.join(repo, 'scripts/eval/judged/checks.js'));
const OLD_CLOSING_HEADING = /^[ \t]*#{1,6}[ \t]*\**[ \t]*Human-run and read-back[ \t]*\**[ \t]*:?[ \t]*\**[ \t]*$/i;
const OLD_MODE_LINE = /^[\s>]*(?:\*\*)?Mode(?:\*\*)?[ \t]*:[ \t]*(?:\*\*)?[ \t]*(Fix card|Engineer answer|Incident answer|Ask first)[ \t]*(?:\*\*)?[ \t]*\.?[ \t]*$/i;

const headings = ['## Human-run and read-back', '### Human-run and read-back', '# Human-run and read-back', '## **Human-run and read-back**', '## Human-run and read-back:', '## **Human-run and read-back:**', '## **Human-run and read-back**:', '##Human-run and read-back', '  ## Human-run and read-back  ', '## human-run and read-back', '## Human-run and read-back ** **', '####### Human-run and read-back', '## Human-run and read-back::', '## Human-run and read-back :*:', '## Human-run and read-back (none)', '**Human-run and read-back**', '## Human run and read back', '## Human-run and read-back.'];
const modes = ['Mode: Fix card', 'Mode: Engineer answer', 'Mode: Incident answer', 'Mode: Ask first', '**Mode: Fix card**', '**Mode:** Fix card', 'Mode: **Fix card**', 'Mode: Fix card.', 'Mode: **Fix card**.', '> Mode: Ask first', 'mode: fix card', 'Mode:Fix card', 'Mode: Fix card  ', 'Mode: Fix card..', 'Mode: Fix card *', 'Mode: Fix card (helpdesk)', '## Mode: Engineer answer', 'Mode: Engineer answer (networking)', 'Mode: Fix  card', 'Mode - Fix card'];
const cell = (b) => (b ? 'accepted' : 'refused');
const rows = (forms, oldRe, newRe) => forms.map((f) => `| \`${JSON.stringify(f).slice(1, -1)}\` | ${cell(oldRe.test(f))} | ${cell(newRe.test(f))} | ${oldRe.test(f) === newRe.test(f) ? 'same' : 'DIFFERENT'} |`);
console.log(['| closing heading form | before F1 | after F1 | |', '|---|---|---|---|', ...rows(headings, OLD_CLOSING_HEADING, CLOSING_HEADING), '', '| mode line form | before F1 | after F1 | |', '|---|---|---|---|', ...rows(modes, OLD_MODE_LINE, MODE_LINE)].join('\n'));
