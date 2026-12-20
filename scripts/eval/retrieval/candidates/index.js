'use strict';
// index.js: loads a retrieval candidate by name from this folder (batch 14, task 6).
//
// A candidate is <name>.js in this folder, exporting { name, description, files, prepare }:
// - name: the file's name; description: one sentence;
// - files: the repository paths (relative) the candidate adds for sessions to read ([] for today);
// - prepare({ ticket, evidence, setup }, { repoRoot }) returns a string, possibly '': the runner's own words, placed on
//   their own lines above the ticket text, never inside the pasted evidence. It is deterministic and may read only the
//   repository's runbooks and knowledge files, never the case id, its expected items, dev-cases.jsonl or the evaluator.
// A name is the plain name of a file here (lowercase letters, digits and dashes, no extension); this loader, a path or a
// name with no file here is refused.

const fs = require('node:fs');
const path = require('node:path');

class CandidateError extends Error {}
const NAME = /^[a-z0-9][a-z0-9-]{0,60}$/;

const names = (dir = __dirname) => fs.readdirSync(dir).filter((f) => f.endsWith('.js') && f !== 'index.js').map((f) => f.slice(0, -3)).sort();

function load(name, dir = __dirname) {
  if (typeof name !== 'string' || !NAME.test(name) || name === 'index' || !fs.readdirSync(dir).includes(`${name}.js`)) {
    throw new CandidateError(`unknown candidate${typeof name === 'string' && NAME.test(name) ? ` ${name}` : ''}: a candidate is the plain name of a file in scripts/eval/retrieval/candidates/ (${names(dir).join(', ')})`);
  }
  const c = require(path.join(dir, `${name}.js`));
  if (!c || c.name !== name || typeof c.description !== 'string' || !Array.isArray(c.files) || !c.files.every((f) => typeof f === 'string' && f !== '') || typeof c.prepare !== 'function') {
    throw new CandidateError(`candidate ${name} does not export { name: '${name}', description, files, prepare }`);
  }
  return c;
}

module.exports = { CandidateError, load, names };
