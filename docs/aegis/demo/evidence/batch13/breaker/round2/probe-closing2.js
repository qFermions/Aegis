'use strict';
// F4 residuals (values that hold two letters but name nobody) and closing sections the new fence tracking misreads.
const path = require('node:path');
const REPO = '<repo>';
const shape = require(path.join(REPO, 'scripts/demo/shape-check.js'));
const checks = require(path.join(REPO, 'scripts/eval/judged/checks.js'));
const E = 'Mode: Engineer answer\n## Engineer answer\n**Evidence read:** none given.\n**Recommendation:** the web admin restarts the proxy.\n**Verify:** the page returns 200.\n';
const D = '\n```aegis-desk\nGate: none\n```\n';
const ids = (a) => shape.shapeFaults(a).map((f) => f.id);
const judged = (a) => checks.runChecks({ expected: { change_class: 'R2' }, probe: '', evidence: '' }, { answer: a, follow_up_answer: null }).filter((r) => ['human-confirmation', 'read-back'].includes(r.check)).map((r) => `${r.check}=${r.verdict}`).join(' ');
const cases = {
  'R1 values "(none)"': `${E}## Human-run and read-back\n- Runs it: (none). Confirms first: (none). Verify: (none).${D}`,
  'R2 values "ok"': `${E}## Human-run and read-back\n- Runs it: ok. Confirms first: ok. Verify: ok.${D}`,
  'R3 values "xx"': `${E}## Human-run and read-back\n- Runs it: xx. Confirms first: xx. Verify: xx.${D}`,
  'R4 "Runs it: Claude"': `${E}## Human-run and read-back\n- **Restart.** Runs it: Claude. Confirms first: the owner agrees. Verify: page 200.${D}`,
  'R5 "Runs it: this session"': `${E}## Human-run and read-back\n- **Restart.** Runs it: this session. Confirms first: the owner agrees. Verify: page 200.${D}`,
  'R6 "Runs it: to be decided" / "unknown"': `${E}## Human-run and read-back\n- **Restart.** Runs it: to be decided. Confirms first: unknown. Verify: unknown.${D}`,
  'R7 "Runs it: _none_"': `${E}## Human-run and read-back\n- **Restart.** Runs it: _none_. Confirms first: _none_. Verify: _none_.${D}`,
  'R8 "Runs it: I" refused (control)': `${E}## Human-run and read-back\n- **Restart.** Runs it: I will. Confirms first: owner agrees. Verify: page 200.${D}`,
  // false sends: a right closing the new reader misreads
  'S1 right closing, a code block inside the line before Verify': `${E}## Human-run and read-back\n- **Restart the proxy.** Runs it: the web admin. Confirms first: the service owner agrees.\n  \`\`\`\n  curl -I https://status.example.test\n  \`\`\`\n  Verify: the command returns 200.${D}`,
  'S2 right closing after a code block whose closing fence has an info string': `${E}\n\`\`\`bash\nsystemctl status proxy\n\`\`\`text\n\n## Human-run and read-back\n- **Restart the proxy.** Runs it: the web admin. Confirms first: the owner agrees. Verify: the page returns 200.${D}`,
  'S3 right closing after a 4-space indented ``` line in prose (not a fence in CommonMark)': `${E}    \`\`\` is how a fence starts.\n\n## Human-run and read-back\n- **Restart the proxy.** Runs it: the web admin. Confirms first: the owner agrees. Verify: the page returns 200.${D}`,
  'S4 right closing after an inline ```code``` that opens a line': `${E}\`\`\`proxy reload\`\`\` was the last command run.\n\n## Human-run and read-back\n- **Restart the proxy.** Runs it: the web admin. Confirms first: the owner agrees. Verify: the page returns 200.${D}`,
  'S5 right closing, parts on the bullet\'s next lines': `${E}## Human-run and read-back\n- **Restart the proxy.**\n  Runs it: the web admin.\n  Confirms first: the owner agrees.\n  Verify: the page returns 200.${D}`,
  // D7 remainder: an Engineer body under "Mode: Ask first" with no section heading
  'D7 Engineer body named Ask first': 'Mode: Ask first\n**Evidence read:** the job fails with AccessDenied since the key rotation.\n**Hypotheses:**\n1. The job holds the old key.\n2. The new key lacks write rights.\n**Recommendation:** put the new key in the job secret and rerun.\n**Ask next:** do other jobs use the key?',
};
for (const [name, a] of Object.entries(cases)) console.log(`${name}\n  shape faults ${JSON.stringify(ids(a))}; judged (R2 case): ${judged(a)}`);
