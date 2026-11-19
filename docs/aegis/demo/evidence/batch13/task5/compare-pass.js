// compare-pass.js <batch12d side-by-side.md> <batch13 side-by-side output>: the batch 12d pass columns of both, per lane and per mode
const fs = require('fs');
const [oldMd, newMd] = process.argv.slice(2);
const old = fs.readFileSync(oldMd, 'utf8').split('\n');
const neu = fs.readFileSync(newMd, 'utf8').split('\n');
// batch 12d's tables: | group | cases | pass as run | fail as run | pass at head | ... with cells "b12 / b12d"
const oldRows = {};
let section = null;
for (const l of old) {
  if (l.startsWith('## Per lane')) section = 'lane'; else if (l.startsWith('## Per mode')) section = 'mode'; else if (l.startsWith('## ')) section = null;
  const cells = l.split('|').map((s) => s.trim());
  if (section && cells.length > 6 && /\//.test(cells[3]) && cells[1] !== 'group') oldRows[`${section}:${cells[1]}`] = { run: cells[3].split(' / ')[1], head: cells[5].split(' / ')[1] };
}
const newRows = {};
section = null;
let group = null;
for (const l of neu) {
  if (l.startsWith('## Per lane')) section = 'lane'; else if (l.startsWith('## Per mode')) section = 'mode'; else if (l.startsWith('## ')) section = null;
  if (l.startsWith('### ')) group = l.slice(4).trim();
  const cells = l.split('|').map((s) => s.trim());
  if (section && group && cells[1] === 'pass as run (of judged)') (newRows[`${section}:${group}`] ||= {}).run = cells[2].split('/')[0];
  if (section && group && cells[1] === 'pass with the checks at head (of judged)') (newRows[`${section}:${group}`] ||= {}).head = cells[2].split('/')[0];
}
let bad = 0;
for (const k of Object.keys(oldRows)) {
  const o = oldRows[k];
  const n = newRows[k] || {};
  const same = o.run === n.run && o.head === n.head;
  if (!same) bad += 1;
  console.log(`${same ? 'same' : 'DIFFERENT'}  ${k}: batch 12d side-by-side.md as run ${o.run}, at head ${o.head}; batch 13 tool (first column) as run ${n.run}, at head ${n.head}`);
}
console.log(`${Object.keys(oldRows).length} groups compared, ${bad} different`);
process.exitCode = bad ? 1 : 0;
