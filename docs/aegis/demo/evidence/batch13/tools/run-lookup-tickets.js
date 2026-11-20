'use strict';
// run-lookup-tickets.js <phase> <out root>: batch 13, task 3. Runs each ticket of task3/tickets.json through
// `node scripts/ask-aegis.js` (its own --max-budget-usd guard, 3.00 a session), at most 4 at a time, each into
// <out root>/<phase>/<ticket id>/ (outside the repository: ask-aegis refuses a folder inside it). The same command
// makes the "before" and the "after" phase; lookup-report.js reads the folders.
const { spawn } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');

// [set]: A, B or C to run one set only (sets B and C were added after set A's before run), or a comma-separated list
// of ticket ids; every ticket by default.
const [phase, outRoot, set] = process.argv.slice(2);
if (!phase || !outRoot) { console.error('usage: run-lookup-tickets.js <phase> <out root> [set | id,id,...]'); process.exit(1); }
const repo = path.resolve(__dirname, '..', '..', '..', '..', '..', '..');
const ids = set && set.includes('-') ? set.split(',') : null;
const tickets = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'task3', 'tickets.json'), 'utf8')).tickets.filter((t) => (ids ? ids.includes(t.id) : !set || t.set === set));

function one(t) {
  const dir = path.join(outRoot, phase, t.id);
  fs.mkdirSync(path.dirname(dir), { recursive: true });
  return new Promise((resolve) => {
    const started = Date.now();
    const child = spawn(process.execPath, ['scripts/ask-aegis.js', t.ticket, '--results-dir', dir, '--max-budget-usd', '3.00'], { cwd: repo, stdio: ['ignore', 'pipe', 'pipe'] });
    let out = '';
    child.stdout.on('data', (d) => { out += d; });
    child.stderr.on('data', (d) => { out += d; });
    child.on('close', (code) => {
      fs.mkdirSync(dir, { recursive: true });
      fs.writeFileSync(path.join(dir, 'stdout.txt'), out);
      console.log(`${t.id} exit ${code} in ${Math.round((Date.now() - started) / 1000)} s`);
      resolve();
    });
  });
}

(async () => {
  const queue = [...tickets];
  await Promise.all(Array.from({ length: 4 }, async () => { while (queue.length) await one(queue.shift()); }));
})();
