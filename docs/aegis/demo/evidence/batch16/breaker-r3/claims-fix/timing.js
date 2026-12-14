// timing.js <root>: ms per long input of claims.test.js:347, three runs each
const c = require(process.argv[2] + '/apps/slack/src/claims.js');
const inputs = ['I' + ' '.repeat(100000) + 'checked Jamf', 'Jamf' + ' \t'.repeat(50000) + 'shows your laptop', '; '.repeat(50000), 'Jamf, '.repeat(20000), 'I could not '.repeat(10000) + 'check'];
for (const [i, text] of inputs.entries()) { const t = []; for (let k = 0; k < 3; k++) { const s = Date.now(); c.lookupClaimProblems(text, []); t.push(Date.now() - s); } console.log(i, t.join(' ')); }
