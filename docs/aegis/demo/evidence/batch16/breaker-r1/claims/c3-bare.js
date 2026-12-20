// the five lines C3 newly refuses in the d-only corpus section are batch 15 evidence lines with a FAIL/pass prefix; the
// prefix hides the condition word that opens the sentence. Each bare sentence through replyChecks, empty log, old -> new
const [prev, cur] = process.argv.slice(2).map((r) => require(require('path').resolve(r, 'apps/slack/src/contract.js')));
const d = (m, s) => JSON.stringify(m.replyChecks(s, {}).d);
for (const s of ['If you are locked out you need to call IT.', 'Once you are locked out you must call IT.', 'Your password expired.']) console.log(`${d(prev, s)} -> ${d(cur, s)}  ${s}`);
