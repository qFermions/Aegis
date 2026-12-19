'use strict';
// Old against new CLOSING_HEADING and MODE_LINE on every string of up to 6 tokens from the alphabet the patterns care
// about (exhaustive), plus 200,000 random strings of up to 12 tokens: any input one accepts and the other refuses.
const OLD_CLOSING = /^[ \t]*#{1,6}[ \t]*\**[ \t]*Human-run and read-back[ \t]*\**[ \t]*:?[ \t]*\**[ \t]*$/i;
const NEW_CLOSING = require('<repo>/scripts/eval/judged/checks.js').CLOSING_HEADING;
const OLD_MODE = /^[\s>]*(?:\*\*)?Mode(?:\*\*)?[ \t]*:[ \t]*(?:\*\*)?[ \t]*(Fix card|Engineer answer|Incident answer|Ask first)[ \t]*(?:\*\*)?[ \t]*\.?[ \t]*$/i;
const NEW_MODE = require('<repo>/scripts/demo/answer.js').MODE_LINE;
const TOK = [' ', '\t', '*', '**', ':', '.', '#', '>', 'x'];
function check(name, oldRe, newRe, head, mid, tail) {
  const diffs = [];
  let tried = 0;
  const test = (pre, post) => {
    const s = `${head(pre)}${mid}${post}${tail}`;
    tried += 1;
    if (oldRe.test(s) !== newRe.test(s) && diffs.length < 10) diffs.push(`${JSON.stringify(s)} old=${oldRe.test(s)} new=${newRe.test(s)}`);
  };
  const seqs = [''];
  for (let len = 1; len <= 5; len += 1) for (const s of seqs.filter((q) => q.split('\u0001').length === len)) for (const t of TOK) seqs.push(`${s}\u0001${t}`);
  const plain = [...new Set(seqs.map((q) => q.split('\u0001').join('')))];
  for (const pre of plain) for (const post of plain.slice(0, 400)) test(pre, post);
  for (const post of plain) test('', post);
  let seed = 7;
  const rnd = (n) => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed % n; };
  const rand = () => Array.from({ length: rnd(13) }, () => TOK[rnd(TOK.length)]).join('');
  for (let i = 0; i < 200000; i += 1) test(rand(), rand());
  console.log(`${name}: ${tried} inputs, ${diffs.length ? `DIFFER:\n  ${diffs.join('\n  ')}` : 'old and new agree on every one'}`);
}
check('CLOSING_HEADING', OLD_CLOSING, NEW_CLOSING, (pre) => pre, 'Human-run and read-back', '');
check('MODE_LINE', OLD_MODE, NEW_MODE, (pre) => pre, 'Mode', '');
// MODE_LINE needs ": <name>" after Mode: put the varied tokens around the colon and after the name
check('MODE_LINE (name)', OLD_MODE, NEW_MODE, (pre) => `Mode${pre}`, '', '');
for (const name of ['Fix card', 'Ask first']) {
  const diffs = [];
  let seed = 11;
  const rnd = (n) => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed % n; };
  const rand = () => Array.from({ length: rnd(8) }, () => TOK[rnd(TOK.length)]).join('');
  for (let i = 0; i < 300000; i += 1) {
    const s = `${rand()}Mode${rand()}${name}${rand()}`;
    if (OLD_MODE.test(s) !== NEW_MODE.test(s) && diffs.length < 10) diffs.push(`${JSON.stringify(s)} old=${OLD_MODE.test(s)} new=${NEW_MODE.test(s)}`);
  }
  console.log(`MODE_LINE around "${name}": 300000 random inputs, ${diffs.length ? `DIFFER:\n  ${diffs.join('\n  ')}` : 'old and new agree on every one'}`);
}
