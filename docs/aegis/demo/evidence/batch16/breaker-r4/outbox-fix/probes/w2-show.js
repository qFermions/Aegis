'use strict';
// w2-show.js (outbox fix round 4): the breaker's W2 name (x, 28 U+3000, a forged entry), which the fix takes (59
// characters), and two names of at most 80 characters that reach column 80 before a forged time: approved through
// review.js, then review show's History as printed and as an 80-column terminal wraps it (a cut at each 80th character;
// U+3000 takes two columns, so the cut overstates nothing here: its run prints as one space).
// Run: TMPDIR=/private/tmp node w2-show.js <repo>
const repo = process.argv[2];
require(`${repo}/scripts/adapters/socket-tripwire.js`);
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const review = require(`${repo}/apps/slack/src/review.js`);
const { Outbox } = require(`${repo}/apps/slack/src/outbox.js`);
const FORGE = '2026-12-13T09:00:00.000Z owner';
(async () => {
  for (const [tag, by] of [['W2', `x${'\u{3000}'.repeat(28)}${FORGE}`], ['X46', `${'x'.repeat(46)} ${FORGE}`], ['B47', `${'\u{2800}'.repeat(47)}${FORGE}`]]) {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'r4fix-w2-'));
    for (const x of ['state', 'guides-a']) fs.mkdirSync(path.join(root, x));
    const config = { stateDir: path.join(root, 'state'), customers: [{ id: 'cust-a', teamId: 'T0AAAA1', helpChannels: ['C0HELPA'], itChannel: 'C0ITA', guidesDir: path.join(root, 'guides-a'), directory: { kind: 'fake', file: 'x' } }] };
    const file = path.join(root, 'config.json');
    fs.writeFileSync(file, JSON.stringify(config));
    const d = new Outbox(config.stateDir).add({ customerId: 'cust-a', threadKey: 'T0AAAA1:C0HELPA:1700000000.000100', channel: 'C0HELPA', threadTs: '1700000000.000100', askerReply: 'Your printer is not broken.', itNote: '', lookups: [], problems: [] });
    const out = [];
    const err = [];
    const run = (args) => review.main([...args, '--config', file], {}, { out: (s) => out.push(s), err: (s) => err.push(s) });
    const code = await run(['approve', d.id, '--by', by]);
    out.length = 0;
    await run(['show', d.id]);
    if (!out.join('').includes('History:')) throw new Error(err.join(''));
    const hist = out.join('').split('\nHistory:\n')[1].split('\n').filter(Boolean);
    console.log(`--- ${tag} (${[...by].length} characters), approve exit ${code}${err.length ? ` ${err.join('').trim()}` : ''}; History as printed:`);
    console.log(hist.join('\n'));
    console.log(`--- ${tag}, as an 80-column terminal wraps it:`);
    console.log(hist.flatMap((l) => l.match(/.{1,80}/gu)).join('\n'));
    fs.rmSync(root, { recursive: true, force: true });
  }
})().catch((e) => { console.error(e); process.exitCode = 1; });
