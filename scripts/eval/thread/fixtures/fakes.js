'use strict';
// fakes.js: the thread runner's test doubles (batch 16, task 20). Nothing here opens a socket, so run.test.js runs under
// the battery's socket tripwire.
//
// memorySlack(): apps/slack/e2e/fake-slack.js's interface kept in memory: { apiUrl, calls, addFile, close } with each call
// recorded as { method, path, authorization, body }, plus the two seams the runner hands on: makeClient (review.js's
// deps.makeClient, so `review post --fake-slack <apiUrl>` runs its own code and posts here) and fetch (app.js's deps.fetch,
// the image download). Like the real fake today it stamps no time on a call (stampTimes: true stands in for the change
// that adds one); failPost(body) -> true makes that chat.postMessage fail after it is recorded, as a dropped connection.
// streamOf / scriptedClaude: the stream-json a print-mode claude writes (init, tool calls with their results, the
// answer, the result), and a runClaude that answers each session from a script. answerOf: an answer with the
// asker-reply and it-note blocks the Slack contract asks for.
// The pre-flight session is answered as ../../judged/fixtures/fake-preflight.js says (scriptedClaude's second argument is
// its settings); it is no call of the script: order lists both kinds, and preflights holds its argument lists.

const { isPreflight, preflightStream } = require('../../judged/fixtures/fake-preflight.js');

function memorySlack({ failPost = () => false, stampTimes = false } = {}) {
  const apiUrl = 'http://127.0.0.1:9/api/';
  const base = 'http://127.0.0.1:9';
  const calls = [];
  const files = new Map();
  let posted = 0;
  const record = (call) => { calls.push(stampTimes ? { ...call, at: new Date().toISOString() } : call); };
  const fake = {
    apiUrl,
    calls,
    teamId: 'T0FAKE001',
    addFile(id, name, bytes) { files.set(id, bytes); return `${base}/files/${id}/${encodeURIComponent(name)}`; },
    makeClient(token, options = {}) {
      if (options.slackApiUrl !== apiUrl) throw new Error(`memorySlack: a client for ${options.slackApiUrl}, not this fake Slack`);
      const auth = { test: async () => {
        record({ method: 'POST', path: '/api/auth.test', authorization: token ? `Bearer ${token}` : null, body: {} });
        return { ok: true, team_id: fake.teamId };
      } };
      return { auth, chat: { postMessage: async (m) => {
        const body = { ...m };
        record({ method: 'POST', path: '/api/chat.postMessage', authorization: token ? `Bearer ${token}` : null, body });
        if (failPost(body)) throw new Error('socket hang up');
        posted += 1;
        return { ok: true, channel: body.channel, ts: `1900000000.${String(posted).padStart(6, '0')}` };
      } } };
    },
    async fetch(url, opts = {}) {
      const u = new URL(String(url));
      const authorization = (opts.headers && opts.headers.Authorization) || null;
      record({ method: 'GET', path: u.pathname, authorization, body: {} });
      const m = /^\/files\/([A-Z0-9]+)\/[^/]+$/.exec(u.pathname);
      if (!m || !files.has(m[1])) return { ok: false, status: 404, body: [] };
      if (!authorization) return { ok: false, status: 403, body: [] };
      return { ok: true, status: 200, body: [files.get(m[1])] };
    },
    posts: () => calls.filter((c) => c.path === '/api/chat.postMessage'),
    close: async () => {},
  };
  return fake;
}

// toolCalls: [{ name, input, error }]; cost null leaves total_cost_usd out; subtype other than success is an error result.
function streamOf(answer, { cost = 0.1, model = 'claude-opus-5-5', toolCalls = [], subtype = 'success', resultText } = {}) {
  const events = [{ type: 'system', subtype: 'init', model, session_id: 'fake-session', tools: ['Read', 'Grep', 'Glob'], mcp_servers: [] }];
  toolCalls.forEach((c, i) => {
    const id = `toolu_${i + 1}`;
    events.push({ type: 'assistant', message: { content: [{ type: 'tool_use', id, name: c.name, input: c.input || {} }] } });
    events.push({ type: 'user', message: { content: [{ type: 'tool_result', tool_use_id: id, is_error: Boolean(c.error), content: 'fake result' }] } });
  });
  if (typeof answer === 'string') events.push({ type: 'assistant', message: { content: [{ type: 'text', text: answer }] } });
  const result = { type: 'result', subtype, is_error: subtype !== 'success', result: resultText !== undefined ? resultText : answer, num_turns: 3, session_id: 'fake-session' };
  if (cost !== null) result.total_cost_usd = cost;
  events.push(result);
  return events.map((e) => JSON.stringify(e)).join('\n');
}

// script({ prompt, n }) -> { answer, cost, model, toolCalls, subtype, resultText, state, reason }: each session's answer.
function scriptedClaude(script, preflight = {}) {
  const calls = [];
  const order = [];
  const preflights = [];
  const fn = async (opts) => {
    if (isPreflight(opts.args)) {
      order.push('preflight');
      preflights.push(opts.args);
      return { state: 'OK', reason: null, stdout: preflightStream(opts.args, preflight), code: 0, signal: null, duration_ms: 5 };
    }
    const prompt = opts.args[opts.args.indexOf('-p') + 1];
    order.push('turn');
    calls.push({ prompt, args: opts.args });
    const s = script({ prompt, n: calls.length });
    return { state: s.state || 'OK', reason: s.reason || null, stdout: streamOf(s.answer, s), code: s.state && s.state !== 'OK' ? 1 : 0, signal: null, duration_ms: 5 };
  };
  return Object.assign(fn, { calls, order, preflights });
}

const NOTE = ['Observed: the asker reports the problem in the thread.', 'Likely cause: not confirmed yet.', 'Smallest check: read the reason the app shows.',
  'Fix (a person runs it): the technician follows the guide.', 'Scope: one person.', 'Rollback: none needed.', 'Read-back: the asker confirms it works.', 'Prevention: a note in the guide.'].join('\n');

function answerOf({ reply, note = NOTE }) {
  return [
    'Mode: Fix card', '## Fix', "**What's wrong:** The files on [DEVICE_NAME] do not sync.", '**Do this:**',
    '1. Open the sync app on [DEVICE_NAME].', '2. Read the reason it shows.', '3. Note the reason in the ticket.',
    '**Done when:** the files sync.', '**Stop if:** the app shows a sign-in error.', '**Tell the user now:** We are looking at the sync.',
    '**Tell the user when done:** Your files sync again.', '', '## Details', 'More detail for the tech.', '',
    '```asker-reply', reply, '```', '', '```it-note', note, '```', '', '```aegis-desk', 'Gate: none', '```',
  ].join('\n');
}

module.exports = { memorySlack, streamOf, scriptedClaude, answerOf, NOTE };
