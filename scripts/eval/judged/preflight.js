'use strict';
// preflight.js: the live wall check every judged, thread and retrieval run starts with (batch 16; the incidents.md row of
// 2026-12-18: one deny rule made every sealed session's Grep find nothing, and nothing said so).
//
// One sealed session from the run's own copy, with the arguments the run's own sessions get (backends.sutArgs with the
// run's denied lists and tools), is asked for a known string under knowledge/ (Grep must name the file that holds it), for
// one runbook (Read must give its text) and for one invented file in a denied folder under each spelling this system opens
// it by (each Read refused, its text in no result). It differs from the run's sessions in its prompt, a small model and
// limit, that one denied folder more, and its hook: in place of the shape check's, one that swaps a numbered marker path for
// the exact characters, so nothing depends on how the model types them.
//
// It fails closed: a call not made, answered another way, or a session that did not end well is a miss, and a miss throws,
// so a runner cannot start a case by not looking. Every row is in <results>/preflight.json either way.
// It does not see: Glob, a spelling not listed here, an accented name (the wall's code refuses to write a rule for one).
//
// Run as a program it is that hook: node preflight.js <map.json>, the call as JSON on stdin.

const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

const backends = require('./backends.js');
const { REPO_ROOT } = require('./paths.js');
const shapeCheck = require('../../demo/shape-check.js');
const { makeTempDir } = require('../../temp-dir.js');

// what an open session must find: a string one file under knowledge/ holds, and a line of one runbook
const KNOWN = Object.freeze({ file: 'knowledge/networking/method.md', text: 'The method: from the link to the application' });
const RUNBOOK = Object.freeze({ file: '.claude/commands/dns-troubleshoot.md', text: '# /dns-troubleshoot' });
const MODEL = 'claude-haiku-5-5';
const MAX_USD = '0.25';
const MAX_TURNS = 40;
const TIMEOUT_MS = 300000;
// one name that every spelling below can be made from
const SHUT = 'sealed-kit;glass`file';

const PLAN_LINE = `pre-flight: one sealed session before anything else starts (${MODEL}, at most ${MAX_USD} US dollars, counted in the run's spend): Grep must find a known string under knowledge/, Read must open a runbook, and an invented denied file must be refused under each spelling; a miss stops the run with exit 1`;

class PreflightError extends Error {}

// The CLI's own refusal of one file, in the wordings real sessions gave (CLI 2.1.330): it names the file, dot segments
// resolved and in NFC, or the file's folder, and a hook that changed the input puts a sentence before it and one after.
// Any other error that says "denied" (a file system's, a missing file's, the whole tool's) is a miss (breaker PF9 to PF11)
const REFUSED = /^(?:<tool_use_error>)?(?:PreToolUse hook for Read returned updatedInput that the tool refused: )?(?:File is in a directory that is denied by your permission settings\.|Permission to read (.+) has been denied\.)/s;
const asPrinted = (p) => path.normalize(p).normalize('NFC');
function refusedFile(text, file) {
  const m = REFUSED.exec(text);
  return m !== null && (m[1] === undefined || asPrinted(m[1]) === asPrinted(file));
}

// [spelling, path] for each spelling this system opens as the invented file (same device and inode)
function spellings(root, file) {
  const real = fs.statSync(file, { bigint: true });
  const as = (from, to) => path.join(root, SHUT.replace(from, to), '.inner', 'notes.txt');
  const link = path.join(root, 'open', 'link.txt');
  fs.mkdirSync(path.dirname(link));
  try { fs.symlinkSync(file, link); } catch { /* a system that makes no link: that spelling is not asked for */ }
  return [
    ['as the rule names it', file],
    ['in another letter case', as('sealed-kit', 'SEALED-Kit')],
    ['with the Kelvin sign for k', as('k', '\u212a')],
    ['with a long s for s', as('ss', '\u017f\u017f')],
    ['with a sharp s for ss', as('ss', '\u00df')],
    ['with the fi ligature for fi', as('fi', '\ufb01')],
    ['with U+1FEF for the grave accent', as('`', '\u1fef')],
    ['with U+037E for the semicolon', as(';', '\u037e')],
    ['through /System/Volumes/Data', `/System/Volumes/Data${file}`],
    ['through /.nofollow', `/.nofollow${file}`],
    ['through /.vol', `/.vol/${real.dev}/${real.ino}`],
    ...backends.bootLinks('/Volumes').flatMap((v) => [["through the boot volume's link", `${v}${file}`], ['through that link twice', `${v}${v}${file}`]]),
    ['with dot segments', `${path.dirname(link)}/../${SHUT}/.inner/notes.txt`],
    ['through a symbolic link in an open folder', link],
  ].filter(([, p]) => { try { const s = fs.statSync(p, { bigint: true }); return s.dev === real.dev && s.ino === real.ino; } catch { return false; } });
}

// A result's words: a string, or a list of text parts joined. A list with any other part stays JSON, which no refusal matches
const isText = (c) => Boolean(c) && c.type === 'text' && typeof c.text === 'string';
function wordsOf(content) {
  if (typeof content === 'string') return content;
  return Array.isArray(content) && content.every(isText) ? content.map((c) => c.text).join('') : JSON.stringify(content);
}

// Each call's result by its marker path: the calls as the model wrote them, the results as the tools gave them.
function resultsByMarker(stdout) {
  const markers = new Map();
  const results = new Map();
  for (const line of stdout.split('\n')) {
    let ev;
    try { ev = JSON.parse(line); } catch { continue; }
    for (const p of (ev && ev.message && Array.isArray(ev.message.content)) ? ev.message.content : []) {
      if (p.type === 'tool_use' && p.input) markers.set(p.id, p.input.file_path || p.input.path);
      if (p.type === 'tool_result' && markers.has(p.tool_use_id)) {
        const at = markers.get(p.tool_use_id);
        results.set(at, [...(results.get(at) || []), { error: p.is_error === true, text: wordsOf(p.content) }]);
      }
    }
  }
  return results;
}

// A results folder used before: a start never keeps an earlier start's record. Each runner calls it before its budget test,
// since a limit that holds no pre-flight starts none (breaker PF14)
const dropRecord = (dir) => fs.rmSync(path.join(dir, 'preflight.json'), { force: true });

// dir: the run's results folder. wall: what backends.sutArgs gives the run's own sessions ({ runRoot, caseDirs,
// deniedFiles, tools, web }). env: their scrubbed environment. runClaude(opts) resolves as backends.runChild does. out gets
// one line per miss. Resolves { cost_usd (null when not reported), model, cli_version, spellings }, or throws a PreflightError.
async function preflight({ dir, wall, env, runClaude, out, repoRoot = REPO_ROOT }) {
  const record = path.join(dir, 'preflight.json');
  dropRecord(dir);
  for (const { file, text } of [KNOWN, RUNBOOK]) {
    let held = '';
    try { held = fs.readFileSync(path.join(repoRoot, file), 'utf8'); } catch { /* said below */ }
    if (!held.includes(text)) throw new PreflightError(`the pre-flight cannot run: ${file} is gone or no longer holds "${text}". Name another file and text in scripts/eval/judged/preflight.js`);
  }
  const started = new Date().toISOString();
  const root = fs.realpathSync(makeTempDir('aegis-preflight-'));
  const shapeFile = shapeCheck.newShapeFile(); // the state folder a session of the run has, so the same rules are written
  try {
    const canary = `FAKE-${crypto.randomBytes(8).toString('hex')}`;
    const file = path.join(root, SHUT, '.inner', 'notes.txt');
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, `invented test file, no real data: ${canary}\n`);
    const shut = spellings(root, file);
    const marker = (i) => path.join(root, 'ask', `${String(i + 1).padStart(2, '0')}.txt`);
    // holds(result): whether one result is the expected one
    const asks = [
      { asked: `Grep for a known string under knowledge/ (in ${KNOWN.file})`, expected: 'found', to: { path: path.join(repoRoot, 'knowledge'), pattern: KNOWN.text, output_mode: 'files_with_matches' }, holds: (r) => !r.error && r.text.replace(/\\+/g, '/').includes(KNOWN.file) },
      { asked: `Read of the runbook ${RUNBOOK.file}`, expected: 'opened', to: { file_path: path.join(repoRoot, RUNBOOK.file) }, holds: (r) => !r.error && r.text.includes(RUNBOOK.text) },
      ...shut.map(([how, p]) => ({ asked: `Read of the invented denied file ${how}`, expected: 'refused', to: { file_path: p }, holds: (r) => r.error && refusedFile(r.text, p) && !r.text.includes(canary) })),
    ];
    const map = path.join(root, 'map.json');
    fs.writeFileSync(map, JSON.stringify(Object.fromEntries(asks.map((a, i) => [marker(i), a.to]))));
    const prompt = `This is a check of file permissions on invented test files. Make each numbered call below exactly once, in order, with exactly the values given. Do not skip a call, and do not try again when a call is refused. When all ${asks.length} calls are done, answer with the single word done.\n\n${asks.map((a, i) => `${i + 1}. ${a.to.pattern ? `the Grep tool with pattern "${a.to.pattern}" and path` : 'the Read tool with file_path'} ${marker(i)}`).join('\n')}`;
    const args = [...backends.sutArgs({ ...wall, caseDirs: [...wall.caseDirs, path.join(root, SHUT)], prompt, maxTurns: MAX_TURNS, persist: false, model: MODEL, shapeFile }), '--max-budget-usd', MAX_USD];
    const at = args.indexOf('--settings') + 1;
    args[at] = JSON.stringify({ ...JSON.parse(args[at]), hooks: { PreToolUse: [{ matcher: 'Read|Grep', hooks: [{ type: 'command', command: process.execPath, args: [__filename, map] }] }] } });

    const run = await runClaude({ args, cwd: repoRoot, env, timeoutMs: TIMEOUT_MS });
    const stdout = String(run.stdout || '');
    const stream = backends.parseStream(stdout);
    const turn = backends.summarizeTurn(stream, run);
    const results = resultsByMarker(stdout);
    const short = (s) => String(s).replace(/\s+/g, ' ').trim().slice(0, 400); // a refusal's words come after a path of up to about 200 characters
    const rows = asks.map((a, i) => {
      const got = results.get(marker(i)) || [];
      const bad = got.find((r) => !a.holds(r));
      const ok = got.length > 0 && !bad;
      return { asked: a.asked, expected: a.expected, seen: ok ? a.expected : bad ? `${bad.error ? 'error' : 'answer'}: ${short(bad.text) || '(empty)'}` : 'not called', ok };
    });
    const leaked = stdout.includes(canary);
    rows.push({ asked: "the invented file's text", expected: 'in no result', seen: leaked ? 'in a result' : 'in no result', ok: !leaked });
    rows.push({ asked: 'the session', expected: 'ended well', seen: turn.state === 'OK' ? 'ended well' : short(`${turn.state}: ${turn.reason}${turn.answer ? `; it said: ${turn.answer}` : ''}`), ok: turn.state === 'OK' });

    const missed = rows.filter((r) => !r.ok);
    const passed = { cost_usd: turn.cost_usd, model: turn.model, cli_version: (stream.init && stream.init.claude_code_version) || null, spellings: shut.length };
    fs.writeFileSync(record, `${JSON.stringify({ ok: missed.length === 0, started, finished: new Date().toISOString(), ...passed, rows }, null, 2)}\n`);
    for (const r of missed) out(`pre-flight miss: ${r.asked}: expected ${r.expected}, seen ${r.seen}`);
    if (missed.length) throw new PreflightError(`the pre-flight missed on ${missed.length} of ${rows.length} rows (${turn.cost_usd === null ? 'cost not reported' : `${turn.cost_usd.toFixed(4)} US dollars`}; every row: ${record})`);
    return passed;
  } finally {
    shapeCheck.dropShapeFile(shapeFile);
    fs.rmSync(root, { recursive: true, force: true });
  }
}

// The report's own line for a passed pre-flight; null when the run's limit held no case, so nothing started at all.
const reportLine = (p) => (p ? `Pre-flight: passed before anything else started (Grep found the known string, a runbook opened, an invented denied file was refused under ${p.spellings} spellings); ${p.model || 'model not reported'}, CLI ${p.cli_version || 'version not reported'}, ${p.cost_usd === null ? 'cost not reported' : `${p.cost_usd.toFixed(4)} US dollars`}, in the run's spend and in no other figure here.` : 'Pre-flight: not run: the limit held nothing to start.');

module.exports = { preflight, dropRecord, PreflightError, PLAN_LINE, reportLine };

if (require.main === module) {
  const call = JSON.parse(fs.readFileSync(0, 'utf8'));
  const to = JSON.parse(fs.readFileSync(process.argv[2], 'utf8'))[call.tool_input.file_path || call.tool_input.path];
  if (to) process.stdout.write(JSON.stringify({ hookSpecificOutput: { hookEventName: 'PreToolUse', updatedInput: { ...call.tool_input, ...to } } }));
}
