'use strict';
// fake-slack.js: a fake of the Slack Web API calls the Slack front door makes (batch 15, apps/slack/DESIGN.md), on
// 127.0.0.1 at a random port: auth.test (Bolt calls it when the app starts with a token), chat.postMessage (the reply and
// the IT note) and a file download URL (an attached image). The app makes no other call (conversations.replies is not
// used: the thread is kept in the app's own state folder). Every request is recorded with its method, path, Authorization
// header, body and the time it came in (at, ms; batch 16, so contract.js outboxChecks can order posts against approvals), and answered from memory; any other method is recorded and answered { ok: false, error:
// 'unknown_method' } so a check sees it. It never forwards anything: there is no client code in it. With dropPosts, every
// chat.postMessage is recorded and its connection dropped with no answer, as when Slack took a post and the answer was lost.
// onPost(call, n) says how the nth chat.postMessage ends, once recorded: nothing (taken and answered), 'drop' (taken, the
// answer lost), 'hang' (taken, never answered), 'lost' (never taken, the connection dropped) or { error } (refused, as
// Slack's ok: false); a promise holds the answer back until it settles. A taken post has call.taken true and its call.ts.
// teamId (the workspace auth.test names) and onPost can also be set on the returned object.
// The driver that injects Slack events into the app is src/fakes.js: InjectingReceiver (a custom Bolt receiver) and
// messageBody (an Events API envelope), used as they are by the in-process tests.

const http = require('node:http');

function parseBody(raw, type) {
  if (/json/.test(type || '')) { try { return JSON.parse(raw); } catch { return { unparsed: raw }; } }
  return Object.fromEntries(new URLSearchParams(raw));
}

// startFakeSlack({ teamId }) -> { base, apiUrl, calls, addFile(id, name, bytes) -> url, posts(), close() }
async function startFakeSlack({ teamId = 'T0FAKE001', dropPosts = false, onPost = null } = {}) {
  const fake = { teamId, onPost };
  const calls = [];
  const files = new Map();
  let posted = 0;
  const server = http.createServer((req, res) => {
    const chunks = [];
    req.on('data', (c) => chunks.push(c));
    req.on('end', async () => {
      const url = new URL(req.url, 'http://127.0.0.1');
      const call = { at: Date.now(), method: req.method, path: url.pathname, authorization: req.headers.authorization || null, body: parseBody(Buffer.concat(chunks).toString('utf8'), req.headers['content-type']) };
      calls.push(call);
      const json = (status, value) => { res.writeHead(status, { 'content-type': 'application/json' }); res.end(JSON.stringify(value)); };
      const method = (/^\/api\/([\w.]+)$/.exec(url.pathname) || [])[1];
      if (req.method === 'POST' && method === 'auth.test') return json(200, { ok: true, url: 'https://fake.example.invalid/', team: 'Fake', user: 'aegis', team_id: fake.teamId, user_id: 'U0FAKEBOT', bot_id: 'B0FAKEBOT' });
      if (req.method === 'POST' && method === 'chat.postMessage') {
        const n = calls.filter((c) => c.path === call.path).length;
        const how = dropPosts ? 'drop' : fake.onPost ? await fake.onPost(call, n) : null;
        if (how === 'lost') { req.socket.destroy(); return; }
        if (how && how.error) return json(200, { ok: false, error: how.error });
        posted += 1;
        const ts = `1900000000.${String(posted).padStart(6, '0')}`;
        Object.assign(call, { taken: true, ts });
        if (how === 'hang') return;
        if (how === 'drop') { req.socket.destroy(); return; }
        return json(200, { ok: true, channel: call.body.channel, ts, message: { text: call.body.text, ts } });
      }
      const file = /^\/files\/([A-Z0-9]+)\/[^/]+$/.exec(url.pathname);
      if (req.method === 'GET' && file && files.has(file[1])) {
        // as Slack: no token, no file (Slack answers a login page)
        if (!call.authorization) { res.writeHead(403, { 'content-type': 'text/html' }); return res.end('<html>sign in</html>'); }
        res.writeHead(200, { 'content-type': 'application/octet-stream' });
        return res.end(files.get(file[1]));
      }
      return json(method ? 200 : 404, { ok: false, error: method ? 'unknown_method' : 'not_found' });
    });
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const base = `http://127.0.0.1:${server.address().port}`;
  return Object.assign(fake, {
    base,
    apiUrl: `${base}/api/`,
    calls,
    addFile(id, name, bytes) { files.set(id, bytes); return `${base}/files/${id}/${encodeURIComponent(name)}`; },
    posts: () => calls.filter((c) => c.path === '/api/chat.postMessage'),
    close: () => new Promise((resolve) => { server.closeAllConnections(); server.close(resolve); }),
  });
}

module.exports = { startFakeSlack };
