'use strict';
// ask-aegis with the repository's fake CLI, answering a 0.8 KB Engineer answer whose closing heading line ends in
// spaces and a stray character. The fake cancels the Stop hook at hook_timeout_ms (standing in for the CLI's 30 s
// limit); then ask-aegis's own finishAnswer reads the answer with no time limit. Prints the wall time of main().
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const REPO = '<repo>';
const ask = require(path.join(REPO, 'scripts/ask-aegis.js'));
const FAKE = path.join(REPO, 'scripts/eval/judged/fixtures/fake-claude.js');
const n = Number(process.argv[2] || 800);
const answer = `Mode: Engineer answer\n## Engineer answer\n**Evidence read:** none.\n## Human-run and read-back${' '.repeat(n)}x\n- **Restart the proxy.** Runs it: the web admin. Confirms first: the owner. Verify: the page returns 200.\n`;
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'aegis-b13-breaker-ask-'));
const home = path.join(dir, 'home');
fs.mkdirSync(home);
const cfg = path.join(dir, 'fake.json');
fs.writeFileSync(cfg, JSON.stringify({ log: path.join(dir, 'calls.jsonl'), sut: { answer, hook_timeout_ms: 2000 } }));
const out = [];
const err = [];
const deps = { backend: { command: process.execPath, prefixArgs: [FAKE, '--fake-config', cfg] }, out: (s) => out.push(s), err: (s) => err.push(s), timeoutMs: 60000, graceMs: 200 };
const t0 = Date.now();
ask.main(['The status page returns 502 after a proxy reload'], { ...process.env, HOME: home, USERPROFILE: home }, deps).then((code) => {
  console.log(JSON.stringify({ n, answer_bytes: Buffer.byteLength(answer), exit: code, wall_ms: Date.now() - t0 }));
  console.log('first stdout line:', JSON.stringify(out.join('').split('\n').find((l) => l.trim()) || ''));
  console.log('stderr:', JSON.stringify(err.join('').slice(0, 300)));
  fs.rmSync(dir, { recursive: true, force: true });
});
