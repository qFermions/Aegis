// The harder folders: this version leaves a reply whose answer was lost, an IT note Slack refused, one whose answer was
// lost, and a post cut while its reply was on the way; then the base's review command tries to post each of them.
// Run: node check-2.js <this version's folder> <the base's folder>. Fake Slack only.
const path = require('node:path'), fs = require('node:fs'), os = require('node:os');
const { spawnSync } = require('node:child_process');
const [NEW, OLD] = process.argv.slice(2);
const n = (m) => require(path.join(NEW, 'apps/slack/src', m)), o = (m) => require(path.join(OLD, 'apps/slack/src', m));
(async () => {
  const { startFakeSlack } = require(path.join(NEW, 'apps/slack/e2e/fake-slack.js'));
  const slack = await startFakeSlack({ teamId: 'T0AAAA1', onPost: (call) => { const t = call.body.text; return /Reply 1|Note 3/.test(t) ? 'lost' : /Note 2/.test(t) ? { error: 'is_archived' } : null; } });
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'aegis-rollback-'));
  for (const d of ['state', 'guides']) fs.mkdirSync(path.join(root, d));
  fs.writeFileSync(path.join(root, 'people.json'), '{}');
  const cfg = path.join(root, 'config.json');
  fs.writeFileSync(cfg, JSON.stringify({ stateDir: path.join(root, 'state'), customers: [{ id: 'cust-a', teamId: 'T0AAAA1', helpChannels: ['C0HELPA'], itChannel: 'C0ITA', guidesDir: path.join(root, 'guides'), directory: { kind: 'fake', file: path.join(root, 'people.json') }, devices: { jamf: null, fleet: null } }] }));
  const run = async (review, args) => { let out = '', err = ''; const code = await review.main([...args, '--config', cfg], {}, { out: (s) => { out += s; }, err: (s) => { err += s; } }); return { code, said: (out + err).slice(0, 170).replace(/\n/g, ' ') }; };
  const { Outbox } = n('outbox.js'), { reviewCode } = n('approval.js'), { loadConfig } = n('config.js');
  const box = new Outbox(path.join(root, 'state')), cust = loadConfig(cfg).customers[0];
  const names = ['a reply whose answer was lost', 'an IT note Slack refused', 'an IT note whose answer was lost', 'a post cut while its reply was on the way'];
  const drafts = names.map((_, i) => box.add({ customerId: 'cust-a', threadKey: `T0AAAA1:C0HELPA:170000000${i + 1}.000100`, channel: 'C0HELPA', threadTs: `170000000${i + 1}.000100`, askerReply: `Reply ${i + 1}.`, itNote: `Note ${i + 1}.`, lookups: [], problems: [] }));
  for (const [i, d] of drafts.entries()) {
    const code = reviewCode(box.get(d.id), cust);
    await run(n('review.js'), ['approve', d.id, '--by', 'tech-1', '--code', code]);
    if (i < 3) console.log(`new post, ${names[i]}:`, await run(n('review.js'), ['post', d.id, '--fake-slack', slack.apiUrl]));
    else { // the lock and the record as a killed run leaves them
      const hold = box.lockPost(d.id);
      box.record(d.id, hold, 'reply', { state: 'sending', channel: 'C0HELPA' }, { code, customer: cust });
      fs.writeFileSync(box.lockFile(d.id), box.lockText(d.id).replace(/pid \d+/, `pid ${spawnSync(process.execPath, ['-e', '']).pid}`));
    }
  }
  const before = slack.posts().filter((c) => c.taken).length;
  for (const [i, d] of drafts.entries()) console.log(`old post, ${names[i]}:`, await run(o('review.js'), ['post', d.id, '--fake-slack', slack.apiUrl]));
  console.log('messages the old version sent:', slack.posts().filter((c) => c.taken).length - before);
  await slack.close(); fs.rmSync(root, { recursive: true, force: true });
})().catch((e) => { console.error('FAILED', e); process.exit(1); });
