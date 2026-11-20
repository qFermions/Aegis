'use strict';
// Slot evasion by bulleted lines under a describing label (a common model layout).
const path = require('node:path');
const REPO = '<repo>';
const shape = require(path.join(REPO, 'scripts/demo/shape-check.js'));
const { fixCard, cardSlots } = require(path.join(REPO, 'scripts/demo/answer.js'));
const expert = require(path.join(REPO, 'scripts/demo/expert-rules.js'));

const card = (block) => `Mode: Fix card\n## Fix\n**What's wrong:** the dock gives no picture.\n**Do this:**\n1. Plug the laptop straight into the screen.\n2. Update the dock firmware.\n3. Try a second laptop.\n${block}\n**Tell the user now:** IT is on it.\n**Tell the user when done:** It works again.\n\n\`\`\`aegis-desk\nGate: none\n\`\`\`\n`;
const cases = {
  'S1 Stop if: three bullets (30 words), no blank line': card('**Done when:** it shows the desktop.\n**Stop if:**\n- no laptop shows a picture even on the plain HDMI cable\n- the screen power light stays off after a full power cycle\n- a second dock fails the same way'),
  'S2 Done when: three bullets (36 words)': card('**Done when:**\n- the screen shows the laptop desktop through the dock within five seconds\n- the picture stays after the laptop sleeps and wakes again\n- a second laptop also shows a picture through the same dock\n**Stop if:** the screen stays dark.'),
  'S3 What\'s wrong label then the sentence on the next line (no blank)': card('**Done when:** it shows the desktop.\n**Stop if:** the screen stays dark.').replace("**What's wrong:** the dock gives no picture.", "**What's wrong:**\nthe new USB-C dock in the meeting room gives no picture on the wall screen for any laptop since it arrived last week."),
};
for (const [name, a] of Object.entries(cases)) {
  const c = fixCard(a);
  console.log(`${name}\n  faults: ${JSON.stringify(shape.shapeFaults(a).map((f) => `${f.id}: ${f.detail}`))}\n  card words ${c.words}; slots ${JSON.stringify(cardSlots(c).map((s) => `${s.label}=${s.words}/${s.budget}`))}\n  modeRow ${expert.modeRow(a).verdict}`);
}
