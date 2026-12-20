// final-analysis.js <run folder> <thread file> [must|mustnot|read <n> <seed>]: one saved thread run, read for what
// compare-threads.js leaves out: what the first answers failed before any send-back, what each send-back was for, the must
// items missed by thread, and a seeded sample of replies to read by hand. Simulated runs only; it reads, it writes nothing.
const fs = require('fs'), path = require('path');
const [dir, threadFile, mode, n, seed] = process.argv.slice(2);
const jsonl = (f) => fs.readFileSync(f, 'utf8').trim().split('\n').map((l) => JSON.parse(l));
const R = jsonl(path.join(dir, 'results.jsonl'));
const T = new Map(jsonl(threadFile).map((t) => [t.id, t]));
const med = (a) => { const s = [...a].sort((x, y) => x - y); return s.length ? (s.length % 2 ? s[(s.length - 1) / 2] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2) : null; };
const count = (a) => Object.entries(a.reduce((m, k) => ({ ...m, [k]: (m[k] || 0) + 1 }), {})).sort((x, y) => y[1] - x[1]);
const LETTERS = new Set(['a', 'b', 'c', 'd', 'e', 'f', 'g', 'other', 'missing']);
const isReply = (f) => LETTERS.has(f);
const id = (r) => `${r.thread} turn ${r.turn}`;

if (!mode) {
  const S = R.filter((r) => r.send_back && Number.isInteger(r.send_back.sends));
  const first = S.map((r) => (r.send_back.sent[0] || []));
  console.log(`turns ${R.length}, with a send-back record ${S.length}, tainted ${R.filter((r) => r.tainted).length}`);
  console.log(`first answers with no (a) to (g) fault: ${first.filter((f) => !f.some(isReply)).length} of ${S.length}; after the send-backs: ${R.filter((r) => r.scores && r.scores.passes_a_to_g).length} of ${R.length}`);
  console.log('faults of the first answers, turns each:', count(first.flatMap((f) => [...new Set(f)])).map(([k, v]) => `${k} ${v}`).join(', '));
  const sends = S.flatMap((r) => r.send_back.sent);
  const kind = (f) => (f.every(isReply) ? 'reply or IT note only' : f.some(isReply) ? 'both' : 'desk answer only');
  console.log(`send-backs ${sends.length}:`, count(sends.map(kind)).map(([k, v]) => `${k} ${v}`).join(', '));
  const deskOnly = S.filter((r) => r.send_back.sends > 0 && r.send_back.sent.every((f) => kind(f) === 'desk answer only'));
  const sec = deskOnly.map((r) => r.send_back.seconds).filter((x) => typeof x === 'number');
  console.log(`turns sent back for the desk answer alone: ${deskOnly.length} of ${S.length}, median ${med(sec)} s, ${Math.min(...sec)} to ${Math.max(...sec)} s`);
  console.log('faults left after the last send-back:', JSON.stringify(count(S.flatMap((r) => r.send_back.left))));
  const L = R.map((r) => r.scores.lookups);
  console.log('lookups expected that did not run:', JSON.stringify(count(L.flatMap((l) => l.expected_not_ran))), '; ran and not named:', JSON.stringify(count(L.flatMap((l) => l.ran_not_named))));
}
if (mode === 'must') for (const r of R) for (const m of r.judge.must.filter((x) => !x.met)) console.log(`${id(r)}: ${m.item}`);
if (mode === 'mustnot') for (const r of R) for (const m of r.judge.must_not.filter((x) => x.present)) console.log(`${id(r)}: ${m.item}\nASKED: ${T.get(r.thread).turns[r.turn - 1].text}\nREPLY\n${r.reply}\nJUDGE: ${r.judge.notes}\n`);
if (mode === 'read') {
  let s = Number(seed) || 1;
  const rnd = () => { s = (s * 1103515245 + 12345) % 2147483648; return s / 2147483648; };
  for (const lane of new Set(R.map((r) => r.lane))) {
    const pool = R.filter((r) => r.lane === lane);
    for (let i = 0; i < Number(n); i += 1) {
      const r = pool.splice(Math.floor(rnd() * pool.length), 1)[0];
      console.log(`===== ${id(r)}\nASKED: ${T.get(r.thread).turns[r.turn - 1].text}\nLOOKUPS ran ${JSON.stringify(r.scores.lookups.ran)} named ${JSON.stringify(r.scores.lookups.named)}; results ${JSON.stringify(r.audit.lookups).slice(0, 1100)}\nREPLY\n${r.reply}\nMUST ${r.judge.must.map((m) => `${m.met ? 'met' : 'MISSED'}: ${m.item}`).join(' | ')}\n`);
    }
  }
}
