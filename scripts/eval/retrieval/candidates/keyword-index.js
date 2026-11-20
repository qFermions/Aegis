'use strict';
// keyword-index.js: the "keyword-index" candidate of the retrieval experiment (batch 14, task 6). The session is told
// to read knowledge/INDEX.md (built by scripts/eval/retrieval/build-keyword-index.js) before it searches. prepare
// returns the runner's own words, the same for every ticket; the ticket never goes into them.

const WORDS = 'Before you search, read knowledge/INDEX.md: each line names a runbook or lane file and the words a ticket about it uses. '
  + 'Open the file whose line holds this ticket\'s words, and search only when no line fits.';

module.exports = {
  name: 'keyword-index',
  description: 'A generated index, knowledge/INDEX.md, of the words a ticket uses for each runbook and lane file, read before any search.',
  files: ['knowledge/INDEX.md'],
  prepare: () => WORDS,
};
