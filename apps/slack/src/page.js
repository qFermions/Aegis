'use strict';
// page.js: the owner's review page for the no-token demo (batch 16, task 24), started by launch.js. An HTTP server on
// 127.0.0.1 at a random port: plain HTML forms and no script at all, so the page loads nothing from anywhere else. The
// owner picks a demo person and types a message as the asker (a new thread or a reply in one); the app drafts it through
// simulated.js, one message at a time. Each draft shows the reply to the asker, the IT note, the lookups, the reply
// contract's checks by letter (draft.checks) and the problems; the owner approves it (an edit first when a text was
// changed), rejects it, or posts an approved one. Approve, reject and edit are outbox.js's, with the name the owner
// types: the history review.js keeps. A post is review.js post --fake-slack in this process, with an empty environment,
// so it takes review.js's lock and history, goes only to the fake Slack, and never reads SLACK_BOT_TOKEN.
// Commercial package 1: each form carries the review code of what the page showed, so an approval, an edit or a rejection
// from a page that is out of date is refused; the page names where both messages go and what became of each; and one that
// may be in Slack is settled here, by review.js reconcile, before anything is sent again.
// Every request needs a Host of 127.0.0.1:<port> or localhost:<port> (a site whose name resolves to this machine is
// refused); every POST needs the token made at this start (the csrf field of each form) and a form body. GET /api/state is
// the same data as JSON, for the tests.

const crypto = require('node:crypto');
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');

const review = require('./review.js');
const { OutboxError, named, shownBy } = require('./outbox.js');
const { destinationsOf, reviewCode, approvalProblem, noteProblem } = require('./approval.js');
const { MESSAGES, uncertain, noteLeft, shownState } = require('./delivery.js');

const MAX_BODY = 64 * 1024;
const MAX_TEXT = 4000;
const DRAFT_ID = /^[0-9]{8}T[0-9]{9}Z-[0-9a-f]{8}$/;
const HEADERS = {
  'cache-control': 'no-store',
  'x-content-type-options': 'nosniff',
  'referrer-policy': 'no-referrer',
  'content-security-policy': "default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'",
};
// the reply contract's checks (docs/aegis/slack/reply-contract.md), in the order the page shows them
const CHECKS = [
  ['a', 'The reply is 150 words or fewer'],
  ['b', 'No heading, list or bold in the reply'],
  ['c', 'At most one question or request'],
  ['d', 'Each lookup it says ran did run, and each lookup that ran is named'],
  ['e', 'No time or deadline the asker or the company did not give'],
  ['f', 'The IT note has its five parts, in order'],
  ['other', 'The other reply rules'],
];
// a draft whose session gave no answer (session.js failed(), or app.js when the turn threw)
const NO_ANSWER = /^the (?:session (?:did not finish|was not started)|turn failed)/;

const esc = (s) => String(s === undefined || s === null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const lf = (s) => String(s).replace(/\r\n?/g, '\n');

class Refused extends Error {
  constructor(status, message, allow = null) { super(message); this.status = status; this.allow = allow; }
}

// The thread records in the state folder (threads.js writes one file per thread), oldest first.
function threadsOf(stateDir) {
  const dir = path.join(stateDir, 'threads');
  let names = [];
  try { names = fs.readdirSync(dir).filter((n) => n.endsWith('.json')); } catch { return []; }
  return names.map((n) => JSON.parse(fs.readFileSync(path.join(dir, n), 'utf8')))
    .map((t) => ({ threadTs: String(t.key).split(':')[2], messages: t.messages }))
    .sort((a, b) => Number(a.threadTs) - Number(b.threadTs));
}

function stateOf(ctx) {
  return {
    simulated: ctx.simulated,
    stateDir: ctx.stateDir,
    threads: threadsOf(ctx.stateDir),
    drafts: ctx.sim.outbox.list().map((d) => ({ ...d, code: reviewCode(d, ctx.customer) })),
    pending: ctx.pending.map(({ user, threadTs, text, state }) => ({ user, threadTs, text, state })),
    errors: ctx.errors,
    slack: ctx.slack.calls.map((c) => ({ at: c.at, method: c.method, path: c.path, authorization: c.authorization !== null, body: c.body })),
  };
}

// ── the HTML ────────────────────────────────────────────────────────────────────────────────────
const STYLE = `body{font:16px/1.45 system-ui,sans-serif;max-width:60rem;margin:1rem auto;padding:0 1rem;color:#1a1a1a}
pre{white-space:pre-wrap;font:inherit;background:#f4f4f4;padding:.5rem;margin:.25rem 0}
.box{border:1px solid #bbb;padding:.5rem 1rem;margin:1rem 0}.note{background:#fff7d6;border-color:#d9b500}
.bad{background:#fde8e8;border-color:#c33}.sim{background:#e8f0fe;border-color:#3367d6}.ok{color:#1b6b1b}.fail{color:#b00}
label{display:block;margin:.5rem 0}textarea,select,input{font:inherit;width:100%;box-sizing:border-box}
button{font:inherit;padding:.3rem 1rem;margin:.5rem .5rem 0 0}table{border-collapse:collapse}td,th{border:1px solid #ccc;padding:.2rem .5rem;text-align:left;vertical-align:top}`;

function layout(title, body) {
  return `<!DOCTYPE html>\n<html lang="en"><head><meta charset="utf-8"><title>${esc(title)}</title><style>${STYLE}</style></head><body>\n${body}\n</body></html>\n`;
}

function checksTable(checks) {
  if (!checks) return '<p>No checks ran: there was no answer to check.</p>';
  const cell = (list) => {
    if (list === null || list === undefined) return '<span>not run (there was no reply to check)</span>';
    if (!list.length) return '<span class="ok">passed</span>';
    return `<span class="fail">failed</span><ul>${list.map((p) => `<li>${esc(p)}</li>`).join('')}</ul>`;
  };
  return `<table><tr><th>Check</th><th>What it checks</th><th>Result</th></tr>${CHECKS.map(([k, what]) => `<tr><td>${esc(k)}</td><td>${esc(what)}</td><td>${cell(checks[k])}</td></tr>`).join('')}</table>`;
}

function draftCard(ctx, d) {
  const failure = (d.problems || []).find((p) => NO_ANSWER.test(p));
  const decided = [...d.history].reverse().find((h) => ['approved', 'rejected', 'posted'].includes(h.action));
  const hidden = `<input type="hidden" name="csrf" value="${esc(ctx.token)}"><input type="hidden" name="code" value="${esc(reviewCode(d, ctx.customer))}">`;
  const nameField = '<label>Your name (it goes into the draft\'s history) <input name="by" required maxlength="80"></label>';
  const to = destinationsOf(d, ctx.customer);
  const sent = ctx.sim.outbox.delivery(d);
  const lookFor = Object.keys(MESSAGES).filter((m) => uncertain(sent[m]));
  // why an approval, given before, does not cover what would be sent now
  const stale = d.status === 'approved' ? approvalProblem(d, ctx.customer) : noteLeft(d, sent) ? noteProblem(d, ctx.customer, sent.reply) : '';
  let actions = '';
  if (ctx.sim.outbox.clearFrees(d)) {
    const went = lookFor.length ? 'a message of it may be in the fake Slack, and what you see there is asked next' : ctx.sim.outbox.went(d) || 'it is not known what it sent';
    actions = `<form method="post" action="/drafts/${esc(d.id)}/clear">${hidden}
<p>A post or a change of this draft was cut before it ended: ${esc(went)}. Free it to go on.</p>
${nameField}<button>Free this draft</button></form>`;
  } else if (lookFor.length) {
    actions = lookFor.map((m) => `<form method="post" action="/drafts/${esc(d.id)}/reconcile">${hidden}<input type="hidden" name="message" value="${esc(m)}"><input type="hidden" name="attempt" value="${esc(sent[m].attempt)}">
<p>The ${esc(MESSAGES[m])} may be in the fake Slack already. Look under "What the fake Slack received" first, then say what you saw. Nothing is sent again before that.</p>
<label>What you saw <select name="result" required><option value="">Choose one</option><option value="found">It is there</option><option value="missing">It is not there</option></select></label>
<label>Its message id, when it is there <input name="ts" maxlength="300"></label>
${nameField}<button>Record what I saw</button></form>`).join('\n');
  } else if (d.status === 'draft' || (d.status === 'approved' && stale)) {
    actions = `${stale ? `<p class="box note">Not covered by its approval any more: ${esc(stale)}.</p>` : ''}<form method="post" action="/drafts/${esc(d.id)}/approve">${hidden}
<label>Reply to the asker (change it here if you want)<textarea name="reply" rows="7">\n${esc(d.askerReply)}</textarea></label>
<label>IT note (change it here if you want)<textarea name="note" rows="9">\n${esc(d.itNote)}</textarea></label>
${nameField}<p>Approve saves any change you made as an edit first. Nothing is posted until you press Post.</p>
<button>Approve</button><button formaction="/drafts/${esc(d.id)}/reject">Reject</button></form>`;
  } else if (d.status === 'approved') {
    actions = `<p>Approved by ${esc(decided ? shownBy(decided) : '')}. Post sends the reply into the thread and the IT note to the IT channel of the fake Slack on this computer, nowhere else.</p>
<form method="post" action="/drafts/${esc(d.id)}/post">${hidden}<button>Post to the fake Slack</button></form>
<form method="post" action="/drafts/${esc(d.id)}/reject">${hidden}${nameField}<button>Reject instead</button></form>`;
  } else if (noteLeft(d, sent) && stale) {
    actions = `<p>The reply is in the thread. The IT note is not in the IT channel yet, and no approval covers it: ${esc(stale)}.</p>
<form method="post" action="/drafts/${esc(d.id)}/approve">${hidden}${nameField}<button>Approve the IT note</button></form>`;
  } else if (noteLeft(d, sent)) {
    actions = `<p>The reply is in the thread. The IT note is not in the IT channel yet; this sends only the note.</p>
<form method="post" action="/drafts/${esc(d.id)}/post">${hidden}<button>Post the IT note</button></form>`;
  } else {
    actions = `<p>${d.status === 'posted' ? 'Posted to the fake Slack.' : `Rejected by ${esc(decided ? shownBy(decided) : '')}.`}</p>`;
  }
  return `<div class="box" id="draft-${esc(d.id)}">
<h4>Draft ${esc(d.id)}: ${esc(d.status)}${d.postUnclear ? ' (a post of it failed and may have reached the fake Slack: look below before you post again)' : ''}</h4>
${ctx.simulated && ctx.made.has(d.id) ? '<p class="box sim"><strong>Simulated session:</strong> no model read this message. The texts below are fixed demo text.</p>' : ''}
${ctx.made.has(d.id) ? '' : '<p class="box note">Made before this start of the page.</p>'}
${failure ? `<p class="box bad"><strong>No model answer.</strong> The Aegis session gave no answer (${esc(failure)}). This happens when the claude command line tool is not installed or not logged in on this computer (open Terminal, run claude and log in), or when the session ran out of time. Answer this person yourself, or send the message again once that is fixed.</p>` : ''}
<h5>Reply to the asker</h5><pre>${esc(d.askerReply) || '(none)'}</pre>
<h5>IT note</h5><pre>${esc(d.itNote) || '(none)'}</pre>
<h5>Where it goes</h5>${to.why ? `<p>Nowhere as it is: ${esc(to.why)}.</p>` : `<ul><li>The reply: workspace ${esc(to.workspace)}, channel ${esc(to.channel)}, thread ${esc(to.thread)}: ${esc(shownState(sent.reply, to.channel))}</li><li>The IT note: channel ${esc(to.itChannel)}: ${esc(shownState(sent.note, to.itChannel))}</li></ul>`}
<h5>Lookups the app ran</h5>${(d.lookups || []).length ? `<ul>${d.lookups.map((e) => `<li>${esc(e.kind)} ${esc(e.query)}: ${e.ok ? 'ok' : 'failed'}: ${esc(e.summary)}</li>`).join('')}</ul>` : '<p>None ran.</p>'}
<h5>Reply contract checks</h5>${checksTable(d.checks)}
<h5>Problems (read these before you approve)</h5>${(d.problems || []).length ? `<ul>${d.problems.map((p) => `<li>${esc(p)}</li>`).join('')}</ul>` : '<p>None.</p>'}
<h5>History</h5><ul>${d.history.map((h) => `<li>${esc(h.at)} ${esc(shownBy(h))}: ${esc(h.action)}${h.fields ? ` (${esc(h.fields.join(', '))})` : ''}</li>`).join('')}</ul>
${actions}</div>`;
}

function pageOf(ctx) {
  const name = (id) => {
    const p = ctx.people.find((x) => x.id === id);
    return p ? `${p.display} (${p.id})` : `someone not in the demo directory (${id})`;
  };
  const threads = threadsOf(ctx.stateDir);
  const drafts = ctx.sim.outbox.list();
  const hidden = `<input type="hidden" name="csrf" value="${esc(ctx.token)}">`;
  const mode = ctx.simulated
    ? '<p class="box sim"><strong>Simulated sessions</strong> (started with --fake-session): no model reads the messages, and every draft holds the same fixed text. This shows the steps, not real answers.</p>'
    : '<p class="box note"><strong>Real sessions:</strong> each message starts an Aegis model session through the claude command line tool on this computer. It takes a minute or more and uses your claude account. If the tool is not installed or not logged in, each draft says so.</p>';
  const send = `<div class="box"><h2>Ask as a demo person</h2><form method="post" action="/send">${hidden}
<label>Who is asking <select name="user">${ctx.people.map((p) => `<option value="${esc(p.id)}">${esc(name(p.id))}</option>`).join('')}</select></label>
<label>Where <select name="thread"><option value="new">A new thread</option>${threads.map((t) => `<option value="${esc(t.threadTs)}">A reply in the thread ${esc(t.threadTs)} started by ${esc(name((t.messages[0] || {}).user))}</option>`).join('')}</select></label>
<label>Their message <textarea name="text" rows="4" required maxlength="${MAX_TEXT}"></textarea></label>
<button>Send as this person</button></form></div>`;
  const working = ctx.pending.length ? `<div class="box note" id="working"><h2>Working</h2><ul>${ctx.pending.map((p) => `<li>${p.state === 'working' ? 'Drafting' : 'Waiting its turn'}: the message from ${esc(name(p.user))}: ${esc(p.text.slice(0, 80))}</li>`).join('')}</ul><p><a href="/">Reload this page</a> to see the draft when it is ready.</p></div>` : '';
  const errors = ctx.errors.length ? `<div class="box bad"><h2>Not drafted</h2><ul>${ctx.errors.map((e) => `<li>${esc(e)}</li>`).join('')}</ul></div>` : '';
  const shown = threads.length ? threads.map((t) => {
    const starter = (t.messages.find((m) => m.kind === 'asker') || {}).user;
    return `<div class="box"><h3>Thread ${esc(t.threadTs)}, started by ${esc(name(starter))}</h3>${t.messages.map((m) => {
      if (m.kind === 'posted') return `<p><strong>Posted in the thread after review:</strong></p><pre>${esc(m.text)}</pre>`;
      const d = drafts.find((x) => x.threadTs === t.threadTs && x.messageTs === m.ts);
      const none = m.user !== starter ? '<p>No draft: only the person who started the thread gets a draft. This message is kept as part of the thread.</p>' : '<p>No draft yet.</p>';
      return `<p><strong>${esc(name(m.user))} wrote:</strong></p><pre>${esc(m.text)}</pre>${d ? draftCard(ctx, d) : none}`;
    }).join('\n')}</div>`;
  }).join('\n') : '<p>No threads yet. Pick a person above and type a message to start one.</p>';
  const posts = ctx.slack.posts();
  const channel = (c) => (c === ctx.customer.itChannel ? 'the IT channel' : c === ctx.customer.helpChannels[0] ? 'the help channel' : c);
  const received = posts.length ? `<ul>${posts.map((c) => `<li>${esc(new Date(c.at).toISOString())}, ${esc(channel(c.body.channel))}${c.body.thread_ts ? `, thread ${esc(c.body.thread_ts)}` : ''}${c.ts ? `, message ${esc(c.ts)}` : ', not taken'}:<pre>${esc(c.body.text)}</pre></li>`).join('')}</ul>` : '<p>Nothing yet.</p>';
  return layout('Aegis Slack demo: review page', `<h1>Aegis Slack demo: review page</h1>
${mode}
<p class="box">Nothing here reaches a real Slack. The Slack on this page is a fake on this computer (127.0.0.1); posting an approved draft sends it only to that fake. Company: ${esc(ctx.customer.company ? ctx.customer.company.label : ctx.customer.id)}. Threads and drafts are kept in ${esc(ctx.stateDir)}, and the record of what was sent in ${esc(ctx.sim.outbox.log.file)}; delete both when you are done.</p>
${send}
${working}${errors}
<h2>Threads</h2>
${shown}
<h2>What the fake Slack received</h2>
${received}`);
}

const errorPage = (status, message) => layout(`Aegis Slack demo: ${status}`, `<h1>Not done</h1><p class="box bad">${esc(message)}</p><p><a href="/">Back to the review page</a></p>`);

// ── the requests ────────────────────────────────────────────────────────────────────────────────
function send(res, status, body, type, extra = {}) {
  res.writeHead(status, { ...HEADERS, 'content-type': type, 'content-length': Buffer.byteLength(body), ...extra });
  res.end(body);
}

async function formOf(req) {
  const type = String(req.headers['content-type'] || '').split(';')[0].trim().toLowerCase();
  if (type !== 'application/x-www-form-urlencoded') throw new Refused(415, 'Send this from the review page\'s own form.');
  const chunks = [];
  let size = 0;
  for await (const c of req) { size += c.length; if (size <= MAX_BODY) chunks.push(c); }
  if (size > MAX_BODY) throw new Refused(413, 'The form is too large.');
  return new URLSearchParams(Buffer.concat(chunks).toString('utf8'));
}

function tokenOk(token, given) {
  const a = Buffer.from(token);
  const b = Buffer.from(String(given || ''));
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

// One send at a time, after its POST was answered: a real session takes a minute or more.
function enqueue(ctx, item) {
  ctx.pending.push(item);
  ctx.queue = ctx.queue.then(async () => {
    item.state = 'working';
    try {
      const turn = await ctx.sim.send({ companyId: ctx.customer.id, user: item.user, text: item.text, threadTs: item.threadTs });
      if (turn.draft) ctx.made.add(turn.draft.id);
    } catch (e) {
      ctx.errors.push(`The message from ${item.user} was not drafted: ${(e && e.message) || e}`);
    } finally {
      ctx.pending.splice(ctx.pending.indexOf(item), 1);
    }
  });
}

function draftOf(ctx, id) {
  const d = DRAFT_ID.test(id) ? ctx.sim.outbox.get(id) : null;
  if (!d) throw new Refused(404, `There is no draft with the id ${id.slice(0, 40)}.`);
  return d;
}
function nameOf(form) {
  const raw = String(form.get('by') || '');
  // breaker r4 W: what the name field takes (maxlength 80), held here for a form sent without the page
  if (raw.length > 80) throw new Refused(400, 'A name is at most 80 characters, as the name field takes.');
  const by = raw.trim();
  if (!named(by)) throw new Refused(400, 'Type your name first: it goes into the draft\'s history.');
  return by;
}

const ROUTES = [
  [/^\/$/, 'GET', 'page'],
  [/^\/api\/state$/, 'GET', 'state'],
  [/^\/send$/, 'POST', 'send'],
  [/^\/drafts\/([^/]+)\/(approve|reject|post|reconcile|clear)$/, 'POST', 'draft'],
];

async function handle(ctx, req, res) {
  if (!ctx.hosts.has(String(req.headers.host || '').toLowerCase())) throw new Refused(403, 'Refused: this page answers only at 127.0.0.1 or localhost with its own port.');
  const { pathname } = new URL(req.url, 'http://127.0.0.1');
  const route = ROUTES.map(([re, method, kind]) => ({ m: re.exec(pathname), method, kind })).find((r) => r.m);
  if (!route) throw new Refused(404, 'There is nothing at this address.');
  if (req.method !== route.method) throw new Refused(405, `Use ${route.method} here.`, route.method);
  if (route.kind === 'page') return send(res, 200, pageOf(ctx), 'text/html; charset=utf-8');
  if (route.kind === 'state') return send(res, 200, JSON.stringify(stateOf(ctx)), 'application/json');

  const form = await formOf(req);
  if (!tokenOk(ctx.token, form.get('csrf'))) throw new Refused(403, 'Refused: the page\'s token is missing or wrong. Open the review page again and use its forms.');
  let to = '/';
  if (route.kind === 'send') {
    const user = String(form.get('user') || '');
    const text = String(form.get('text') || '').trim();
    const thread = String(form.get('thread') || 'new');
    if (!ctx.people.some((p) => p.id === user)) throw new Refused(400, 'Pick a demo person from the list.');
    if (!text) throw new Refused(400, 'Type a message first.');
    if (text.length > MAX_TEXT) throw new Refused(400, `The message is longer than ${MAX_TEXT} characters.`);
    if (thread !== 'new' && !threadsOf(ctx.stateDir).some((t) => t.threadTs === thread)) throw new Refused(404, 'There is no thread with that id yet. Choose "A new thread" to start one.');
    enqueue(ctx, { user, text, threadTs: thread === 'new' ? null : thread, state: 'waiting' });
    to = '/#working';
  } else {
    const [, id, action] = route.m;
    const d = draftOf(ctx, id);
    const outbox = ctx.sim.outbox;
    const seen = { code: String(form.get('code') || ''), customer: ctx.customer };
    // review.js in this process, with an empty environment; what it refuses is a 409, what failed on the way a 502
    const run = async (...args) => {
      const said = [];
      const code = await review.main([...args, '--config', ctx.sim.config.configFile], {}, { out: () => {}, err: (s) => said.push(s) });
      if (code !== 0) throw new Refused(code === 1 ? 409 : 502, said.join('').replace(/^review: /gm, '').trim() || 'The post failed.');
    };
    if (action === 'approve') {
      const by = nameOf(form);
      const edits = {};
      for (const [field, key] of [['reply', 'askerReply'], ['note', 'itNote']]) {
        const given = form.get(field);
        if (typeof given === 'string' && lf(given) !== lf(d[key])) edits[key] = lf(given);
      }
      outbox.approve(id, by, { ...seen, edits });
    } else if (action === 'reject') {
      outbox.reject(id, nameOf(form), seen.code ? seen : null);
    } else if (action === 'reconcile') {
      const by = nameOf(form);
      await run('reconcile', id, '--by', by, ...['message', 'result', 'ts', 'attempt'].flatMap((k) => [`--${k}`, String(form.get(k) || '')]));
    } else if (action === 'clear') {
      await run('clear', id, '--by', nameOf(form));
    } else {
      if (seen.code && seen.code !== reviewCode(d, ctx.customer)) throw new Refused(409, 'The draft changed since this page was made. Reload the page and read it again.');
      await run('post', id, '--fake-slack', ctx.slack.apiUrl);
    }
    to = `/#draft-${id}`;
  }
  res.writeHead(303, { ...HEADERS, location: to, 'content-length': 0 });
  res.end();
}

// startPage({ sim, slack, customer, people, simulated, stateDir }) -> { url, port, close }
// sim: startSimulated's; slack: startFakeSlack's; people: [{ id, display }] the owner may ask as.
function startPage({ sim, slack, customer, people, simulated, stateDir }) {
  const ctx = { sim, slack, customer, people, simulated, stateDir, token: crypto.randomBytes(32).toString('hex'), hosts: new Set(), pending: [], errors: [], made: new Set(), queue: Promise.resolve() };
  const server = http.createServer((req, res) => {
    handle(ctx, req, res).catch((e) => {
      if (res.headersSent) { res.destroy(); return; }
      const known = e instanceof Refused || e instanceof OutboxError;
      const status = e instanceof Refused ? e.status : e instanceof OutboxError ? 409 : 500;
      send(res, status, errorPage(status, known ? e.message : `Something went wrong: ${(e && e.message) || e}`), 'text/html; charset=utf-8', e.allow ? { allow: e.allow } : {});
    });
  });
  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address();
      ctx.hosts = new Set([`127.0.0.1:${port}`, `localhost:${port}`]);
      resolve({ url: `http://127.0.0.1:${port}/`, port, close: () => new Promise((r) => { server.closeAllConnections(); server.close(() => r()); }) });
    });
  });
}

module.exports = { startPage };
