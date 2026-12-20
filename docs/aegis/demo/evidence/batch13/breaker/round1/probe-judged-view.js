'use strict';
// What the judged runner's record and the desk's rows make of an answer once finishAnswer has put the fault line first.
const path = require('node:path');
const REPO = '<repo>';
const shape = require(path.join(REPO, 'scripts/demo/shape-check.js'));
const expert = require(path.join(REPO, 'scripts/demo/expert-rules.js'));
const { answerChecks } = require(path.join(REPO, 'scripts/demo/answer.js'));
const checks = require(path.join(REPO, 'scripts/eval/judged/checks.js'));
// a card within 150 words with one slot over (Stop if 11 of 10), the kind the real chat produced (real-sessions.md round 2)
const raw = `Mode: Fix card\n## Fix\n**What's wrong:** the dock gives no picture.\n**Do this:**\n1. Plug the laptop straight into the screen.\n2. Update the dock firmware.\n3. Try a second laptop.\n**Done when:** it shows the desktop.\n**Stop if:** no laptop shows a picture on the screen even with the cable.\n**Tell the user now:** IT is on it.\n**Tell the user when done:** It works again.\n\n\`\`\`aegis-desk\nGate: none\n\`\`\`\n`;
const shaped = shape.finishAnswer({ file: null, answer: raw }).answer;
const rows = (a) => answerChecks(a, { profile: '', ticket: 'The meeting room dock shows no picture.' }).filter((r) => r.verdict === 'fail').map((r) => r.check);
for (const [name, a] of [['raw', raw], ['after finishAnswer', shaped]]) {
  const m = expert.answerMode(a);
  console.log(`${name}: first line ${JSON.stringify(a.split('\n')[0].slice(0, 80))}\n  answerMode.named=${m.named} (judged mode_match reads this) ; modeRow=${expert.modeRow(a).verdict}\n  desk answer rows failing: ${JSON.stringify(rows(a))}\n  judged deterministic checks failing: ${JSON.stringify(checks.runChecks({ expected: { change_class: 'R1' }, probe: '', evidence: '' }, { answer: a, follow_up_answer: null }).filter((r) => r.applies && r.verdict === 'fail').map((r) => r.check))}`);
}
