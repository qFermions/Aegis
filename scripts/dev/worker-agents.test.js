'use strict';
// Batch 14, task 5: the four run workers' cards in .claude/agents/ and the breaker's Bash hook.
// Wrong implementations these catch: a card that leaves model or effort out (it would inherit the session's), a
// worker whose tools include Agent or Task (it could start agents), a scout or specialist with an edit or shell tool,
// a breaker without its hook, and a hook that lets a shell operator, another program, or a plain script through.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { allowed, decide } = require('./breaker-bash-hook.js');

const ROOT = path.resolve(__dirname, '..', '..');
const AGENTS = path.join(ROOT, '.claude', 'agents');

function frontmatter(file) {
  const text = fs.readFileSync(path.join(AGENTS, file), 'utf8');
  const m = /^---\n([\s\S]*?)\n---\n/.exec(text);
  assert.ok(m, `${file}: no frontmatter`);
  const fields = {};
  for (const line of m[1].split('\n')) {
    const kv = /^([A-Za-z]+):\s*(.*)$/.exec(line);
    if (kv) fields[kv[1]] = kv[2];
  }
  return { fields, raw: m[1] };
}
const tools = (s) => s.split(',').map((t) => t.trim()).filter(Boolean);

const WORKERS = {
  'builder.md': { model: 'opus', effort: 'xhigh', tools: ['Read', 'Edit', 'Write', 'Grep', 'Glob', 'Bash'] },
  'scout.md': { model: 'opus', effort: 'medium', tools: ['Read', 'Grep', 'Glob'] },
  'breaker.md': { model: 'opus', effort: 'high', tools: ['Read', 'Grep', 'Glob', 'Bash'] },
  'senior-specialist.md': { model: 'fable', effort: 'high', tools: ['Read', 'Grep', 'Glob'] },
};

test('batch 14: each worker card sets its name, description, tools, model and effort explicitly', () => {
  for (const [file, want] of Object.entries(WORKERS)) {
    const { fields } = frontmatter(file);
    assert.equal(fields.name, file.replace(/\.md$/, ''), `${file}: name`);
    assert.ok(fields.description && fields.description.length > 40, `${file}: description`);
    assert.equal(fields.model, want.model, `${file}: model`);
    assert.equal(fields.effort, want.effort, `${file}: effort`);
    assert.deepEqual(tools(fields.tools), want.tools, `${file}: tools`);
  }
});

test('batch 14: no worker can start agents, and the scout and the specialist cannot edit or run commands', () => {
  for (const file of Object.keys(WORKERS)) {
    const t = tools(frontmatter(file).fields.tools);
    for (const banned of ['Agent', 'Task']) assert.ok(!t.some((x) => x === banned || x.startsWith(`${banned}(`)), `${file}: ${banned}`);
  }
  for (const file of ['scout.md', 'senior-specialist.md']) {
    const t = tools(frontmatter(file).fields.tools);
    for (const banned of ['Edit', 'Write', 'Bash', 'NotebookEdit', 'MultiEdit']) assert.ok(!t.includes(banned), `${file}: ${banned}`);
  }
});

test('batch 14: the breaker carries the PreToolUse hook on Bash that runs breaker-bash-hook.js', () => {
  const { raw } = frontmatter('breaker.md');
  assert.match(raw, /^hooks:\n  PreToolUse:\n    - matcher: "Bash"\n      hooks:\n        - type: command\n          command: node "\$CLAUDE_PROJECT_DIR\/scripts\/dev\/breaker-bash-hook\.js"$/m);
  assert.ok(fs.existsSync(path.join(ROOT, 'scripts', 'dev', 'breaker-bash-hook.js')));
});

test('batch 14: the six cards that named fable before batch 14 still name it', () => {
  for (const file of ['atlas.md', 'forge.md', 'tier1-support.md', 'tier2-support.md', 'warden.md', 'zac.md']) {
    assert.equal(frontmatter(file).fields.model, 'fable', file);
  }
});

test('batch 14: the breaker hook lets through node --test on test files only', () => {
  for (const ok of [
    'node --test',
    'node --test scripts/demo/shape-check.test.js',
    'TMPDIR=/private/tmp node --test scripts/eval/judged/*.test.js scripts/*.test.js',
    'node --test --test-name-pattern="typed host" scripts/mcp/aegis-tools/tools.test.js',
    "node --test --test-name-pattern='batch 13, task 2' scripts/eval/judged/checks.test.js",
    'node --test --test-concurrency=1 apps/slack/test/outbox.test.mjs',
  ]) assert.equal(allowed(ok), true, ok);
});

test('batch 14: the breaker hook refuses shell operators, other programs, plain scripts and odd input', () => {
  for (const bad of [
    'node --test; rm -rf scripts',
    'node --test && git push',
    'node --test scripts/x.test.js | tee /tmp/out',
    'node --test > out.txt',
    'node --test $(cat list)',
    'node --test `cat list`',
    'node --test scripts/ask-aegis.js',
    'node --test scripts/../../etc/x.test.js',
    'node -e "require(1)"',
    'node --test --require ./evil.js scripts/x.test.js',
    'node --test --import=./evil.mjs scripts/x.test.js',
    'FOO=1 node --test',
    'TMPDIR=/tmp/a;b node --test',
    'git status',
    'cat scripts/x.test.js',
    'node --test "unclosed',
    'node --test\nrm x',
    '',
  ]) assert.equal(allowed(bad), false, JSON.stringify(bad));
  assert.equal(allowed(undefined), false);
  assert.equal(allowed('node --test ' + 'a.test.js '.repeat(300)), false, 'too long');
});

// Security review round 1: node imports a custom --test-reporter in the runner, so its top level runs. Wrong
// implementations caught: refusing only ./ or / values, reusing TEST_FILE for the value, an unanchored built-in list,
// checking the text before quotes come off, widening to --test-reporter-destination, and dropping the flag altogether.
// Each list is filtered whole so a red run names every case that leaks, not just the first.
test('batch 14, security r1: the breaker hook allows only the built-in --test-reporter names, never a module path', () => {
  const leaks = [
    'node --test --test-reporter=./scripts/replay/replay-demo.js',
    'TMPDIR=tasks node --test --test-reporter=./scripts/replay/replay-demo.js',
    'node --test --test-reporter=/tmp/x.js',
    'node --test --test-reporter=scripts/x.test.js',
    'node --test --test-reporter="./a.js"',
    'node --test --test-reporter=@scope/pkg',
    'node --test --test-reporter=spec/../../x.js',
    'node --test --test-reporter=specx',
    'node --test --test-reporter=spec --test-reporter-destination=/tmp/out scripts/dev/claim.test.js',
  ].filter((c) => allowed(c) !== false);
  assert.deepEqual(leaks, [], 'these reach node with a reporter it would import');
  const refused = ['spec', 'tap', 'dot', 'junit', 'lcov']
    .map((r) => `node --test --test-reporter=${r} scripts/dev/claim.test.js`)
    .filter((c) => allowed(c) !== true);
  assert.deepEqual(refused, [], 'a built-in reporter is refused');
});

// Code review round 1, F5: an absolute test path runs any .test.js on the machine. Wrong implementations caught: the
// base TEST_FILE, a check on the text before quotes come off, a check on the first path only, a rule that refuses
// every leading . (so ./ and globs fail), and a SAFE widened to ~ or : without a path rule (the ~ and C: cases).
test('batch 14, code review r1, F5: the breaker hook allows test paths relative to the repository only', () => {
  const leaks = [
    'node --test /Users/x/other-project/test/a.test.js',
    'node --test "/tmp/a.test.js"',
    'node --test scripts/dev/claim.test.js /Users/x/a.test.js',
    "node --test '/Users/**/*.test.js'",
    'node --test ~/x/a.test.js',
    'node --test C:/x/a.test.js',
  ].filter((c) => allowed(c) !== false);
  assert.deepEqual(leaks, [], 'these run a test file outside the repository');
  const refused = [
    'node --test ./scripts/dev/claim.test.js',
    "node --test 'scripts/**/*.test.js'",
    "node --test '*.test.js'",
  ].filter((c) => allowed(c) !== true);
  assert.deepEqual(refused, [], 'a relative test path is refused');
});

// Code review round 1, F6: a relative TMPDIR points temporary writes into the repository. Wrong implementations
// caught: the base ENV, a rule that only wants a / somewhere, any absolute path, a /tmp prefix with no segment
// boundary, a prefix check with no .. check (both forms), /tmp found anywhere, and an exact-paths-only rule.
test('batch 14, code review r1, F6: the breaker hook allows TMPDIR only under /tmp or /private/tmp', () => {
  const run = (dir) => `TMPDIR=${dir} node --test scripts/dev/claim.test.js`;
  const leaks = [
    'tasks', './tasks', '/Users/x/repo/tasks', '/tmpx', '/tmp/../Users/x/repo/tasks', '/private/tmp/../../Users/x', '/var/tmp',
  ].map(run).filter((c) => allowed(c) !== false);
  assert.deepEqual(leaks, [], 'these point temporary writes outside /tmp and /private/tmp');
  const refused = ['/tmp', '/tmp/', '/private/tmp/b14-run', '/tmp/aegis-b14/run.1']
    .map(run).filter((c) => allowed(c) !== true);
  assert.deepEqual(refused, [], 'a TMPDIR under /tmp or /private/tmp is refused');
});

test('batch 14: the hook as a process blocks with exit 2, lets an allowed call through, fails closed on bad input', () => {
  const script = path.join(ROOT, 'scripts', 'dev', 'breaker-bash-hook.js');
  const run = (input) => spawnSync(process.execPath, [script], { input, encoding: 'utf8' });
  const ok = run(JSON.stringify({ tool_name: 'Bash', tool_input: { command: 'node --test scripts/dev/claim.test.js' } }));
  assert.equal(ok.status, 0);
  const no = run(JSON.stringify({ tool_name: 'Bash', tool_input: { command: 'git push origin HEAD' } }));
  assert.equal(no.status, 2);
  assert.match(no.stderr, /only `node --test`/);
  assert.equal(run('not json').status, 2);
  assert.equal(decide(JSON.stringify({ tool_name: 'Read', tool_input: { file_path: 'x' } })).code, 0);
});
