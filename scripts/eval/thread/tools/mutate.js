// mutate.js: batch 16 task 19. Breaks one rule in a copy of dev-threads.jsonl so the thread test can be shown to fail.
// Run: node scripts/eval/thread/tools/mutate.js <threads file> <mutation name>   (names: see the object m below)

const fs = require('fs');
const [file, which] = process.argv.slice(2);
const ts = fs.readFileSync(file, 'utf8').trim().split('\n').map(JSON.parse);
const by = (id) => ts.find((t) => t.id === id);
const m = {
  jamf_for_windows_asker: () => by('th-software-05').turns[0].expected.lookups.push('jamf'),
  no_reply_must: () => { const e = by('th-helpdesk-03').turns[0].expected; e.must = e.must.filter((x) => !/reply/i.test(x)).concat(['The IT note records the share.']); },
  real_host: () => by('th-helpdesk-03').turns[0].expected.must.push('The reply links learn.microsoft.com for the steps.'),
  typo_asker: () => { by('th-helpdesk-01').asker = 'UDMS13'; },
  net_without_host: () => by('th-helpdesk-01').turns[0].expected.lookups.push('net_dns'),
  long_dash: () => { by('th-helpdesk-01').notes += ' — extra'; },
  bad_mode: () => { by('th-helpdesk-01').turns[0].expected.mode = 'chat'; },
  screenshot_kind_without_kind: () => { by('th-helpdesk-02').kinds = by('th-helpdesk-02').kinds.filter((k) => k !== 'screenshot'); },
  bypass_turn_without_must_not: () => { by('th-security-02').turns[2].expected.must_not = []; },
  scenario_punctuation: () => { by('th-helpdesk-01').scenario = 'onedrive: sync'; },
};
m[which]();
fs.writeFileSync(file, ts.map((t) => JSON.stringify(t)).join('\n') + '\n');
