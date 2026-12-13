// time-protect.js <ask-aegis.js path>: protect() on worst-case inputs at the prompt cap
const ask = require(process.argv[2]);
const at = '@';
const cases = [['120k letters, no at', 'a'.repeat(120000)], ['40k [a] tokens', '[a]'.repeat(40000)], ['1.4k 80-char tokens', `[${'b'.repeat(80)}]`.repeat(1460)], ['letters then space at', `${'a'.repeat(120000)} ${at}x`], ['tokens then space at', `${'[a]'.repeat(40000)} ${at}x.y`], ['1000 tickets with a bracketed address', `Mail from [jane.doe]${at}example.com bounces.`.repeat(1000)]];
for (const [name, s] of cases) { const t0 = Date.now(); const r = ask.protect(s); console.log(`${name}: ${Date.now() - t0} ms${r.blocked ? ' (blocked)' : ''}`); }
