'use strict';
// attachments.test.js: only images, known by their first bytes, at most 5 MB each and 4 per message, saved under safe
// names in the turn's folder (apps/slack/DESIGN.md, src/attachments.js). Each test names the wrong implementation it
// catches.

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const { makeTempDir } = require('../../../scripts/temp-dir.js');
const { fetchImages, slackFiles, MAX_BYTES, MAX_IMAGES } = require('./attachments.js');

// a one-pixel PNG generated for this test, kept as base64 because the pre-commit scan refuses binary files
const PNG = Buffer.from(fs.readFileSync(path.join(__dirname, '..', 'fixtures', 'images', 'one-pixel.png.b64'), 'utf8'), 'base64');
const JPEG = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(16)]);
const GIF = Buffer.concat([Buffer.from('GIF89a', 'latin1'), Buffer.alloc(16)]);
const WEBP = Buffer.concat([Buffer.from('RIFF', 'latin1'), Buffer.alloc(4), Buffer.from('WEBPVP8 ', 'latin1'), Buffer.alloc(16)]);

let n = 0;
const file = (over = {}) => { n += 1; return { id: `F${String(n).padStart(6, '0')}`, name: 'screen.png', mimetype: 'image/png', filetype: 'png', size: PNG.length, ...over }; };
// A fake Slack file client: answers by file id, records every download.
function client(answers) {
  const calls = [];
  return { calls, download: async (f) => { calls.push(f.id); const v = answers[f.id]; if (v instanceof Error) throw v; return v; } };
}
function withDest(fn) {
  const root = makeTempDir('aegis-slack-attachments-');
  return Promise.resolve(fn(path.join(root, 'turn'))).finally(() => fs.rmSync(root, { recursive: true, force: true }));
}
const listed = (dir) => (fs.existsSync(dir) ? fs.readdirSync(dir).sort() : []);

// Catches: a record that names the claimed type instead of the checked one, a file saved somewhere else than the
// turn's folder, or saved readable by other users.
test('an image reaches the turn\'s folder, and its record names it, its path, its checked type and its size', () => withDest(async (dest) => {
  const f = file();
  const out = await fetchImages([f], client({ [f.id]: PNG }), dest);
  assert.equal(out.length, 1);
  assert.deepEqual(out.skipped, []);
  assert.deepEqual({ ...out[0], path: path.relative(dest, out[0].path) }, { name: 'screen.png', path: '1-screen.png', mimetype: 'image/png', bytes: PNG.length });
  assert.ok(fs.readFileSync(out[0].path).equals(PNG));
  if (process.platform !== 'win32') assert.equal(fs.statSync(out[0].path).mode & 0o777, 0o600);
}));

// Catches: a type taken from the name or the mimetype Slack reports instead of the bytes (a JPEG named .png would be
// recorded as a PNG), and a detector that knows only PNG.
test('each of the four kinds is known by its first bytes, whatever the name says', () => withDest(async (dest) => {
  const files = [file({ name: 'a.png' }), file({ name: 'b.png' }), file({ name: 'c.gif', mimetype: 'image/gif' }), file({ name: 'd.webp', mimetype: 'image/webp' })];
  const out = await fetchImages(files, client({ [files[0].id]: JPEG, [files[1].id]: PNG, [files[2].id]: GIF, [files[3].id]: WEBP }), dest);
  assert.deepEqual(out.map((r) => [r.mimetype, path.basename(r.path)]), [['image/jpeg', '1-a.jpg'], ['image/png', '2-b.png'], ['image/gif', '3-c.gif'], ['image/webp', '4-d.webp']]);
}));

// Catches: a check on the name or the mimetype only, so a text file named .png and sent as image/png is saved.
test('a file named .png that is not an image by its first bytes is skipped, and nothing is written', () => withDest(async (dest) => {
  const f = file({ name: 'notes.png' });
  const out = await fetchImages([f], client({ [f.id]: Buffer.from('this is plain text, not a picture') }), dest);
  assert.equal(out.length, 0);
  assert.deepEqual(out.skipped.map((s) => s.name), ['notes.png']);
  assert.match(out.skipped[0].reason, /first bytes/);
  assert.deepEqual(listed(dest), []);
}));

// Catches: a size check on Slack's reported size only (the bytes received may be more), and one made after the
// download when the reported size already says no.
test('a file over 5 MB is skipped: before the download when its reported size says so, after it when the bytes do', () => withDest(async (dest) => {
  const big = file({ size: MAX_BYTES + 1 });
  const lying = file({ size: 100 });
  const c = client({ [big.id]: PNG, [lying.id]: Buffer.concat([PNG, Buffer.alloc(MAX_BYTES)]) });
  const out = await fetchImages([big, lying], c, dest);
  assert.equal(out.length, 0);
  assert.deepEqual(c.calls, [lying.id], 'the file reported as too big is not downloaded');
  assert.ok(out.skipped.every((s) => /5 MB/.test(s.reason)), JSON.stringify(out.skipped));
  assert.deepEqual(listed(dest), []);
}));

// Catches: a path built by joining the folder with Slack's file name, which a name holding "../" (or "..\") would
// walk out of the turn's folder.
test('a file name holding ../ or other separators is made safe and stays in the turn\'s folder', () => withDest(async (dest) => {
  const names = ['../../outside.png', '..\\..\\win.png', '..', '.hidden.png', 'a b;c$(x).png'];
  const files = names.map((name) => file({ name }));
  const out = await fetchImages(files, client(Object.fromEntries(files.map((f) => [f.id, PNG]))), dest);
  assert.equal(out.length, 4, 'four per message');
  for (const r of out) {
    assert.equal(path.dirname(r.path), dest);
    assert.match(path.basename(r.path), /^\d+-[A-Za-z0-9_-]+\.png$/);
  }
  assert.deepEqual(listed(path.dirname(dest)), ['turn'], 'nothing written beside the turn\'s folder');
}));

// Catches: no limit on images per message, and a limit counted on files offered rather than images saved.
test('at most 4 images are saved per message; the rest are skipped with the reason', () => withDest(async (dest) => {
  const files = [file({ name: 'x.pdf', mimetype: 'application/pdf', filetype: 'pdf' }), ...Array.from({ length: 6 }, () => file())];
  const out = await fetchImages(files, client(Object.fromEntries(files.map((f) => [f.id, PNG]))), dest);
  assert.equal(out.length, MAX_IMAGES);
  assert.equal(MAX_IMAGES, 4);
  assert.equal(out.skipped.filter((s) => /4 images/.test(s.reason)).length, 2);
}));

// Catches: a module that downloads every file before looking at it (a PDF or a ZIP needs no download to be refused),
// and one that stops at the first failed download.
test('a file that is not an image by its name and type is skipped without a download; a failed download is skipped and the rest go on', () => withDest(async (dest) => {
  const pdf = file({ name: 'report.pdf', mimetype: 'application/pdf', filetype: 'pdf' });
  const broken = file();
  const empty = file();
  const good = file({ name: 'ok.png' });
  const c = client({ [pdf.id]: PNG, [broken.id]: new Error('fake network error'), [empty.id]: 'not a buffer', [good.id]: PNG });
  const out = await fetchImages([pdf, broken, empty, good, null], c, dest);
  assert.deepEqual(c.calls, [broken.id, empty.id, good.id]);
  assert.deepEqual(out.map((r) => r.name), ['ok.png']);
  assert.deepEqual(out.skipped.map((s) => s.name), ['report.pdf', 'screen.png', 'screen.png', '(no name)']);
  assert.match(out.skipped[0].reason, /not an image/);
  assert.match(out.skipped[1].reason, /download failed/);
}));

// slackFiles: Slack's file download, the client fetchImages takes in the app (batch 15, the e2e builder). A fake fetch
// records each request and answers as it is told; nothing here opens a socket.
const TOKEN = 'fake-bot-' + 'token';
function fakeFetch(answer = () => new Response(PNG)) {
  const calls = [];
  const fn = async (url, init) => { calls.push({ url: String(url), init }); return answer(url, init); };
  fn.calls = calls;
  return fn;
}

// Catches: the bot token sent to whatever URL an event's file record names (another host would receive it), a redirect
// followed with the token, a look-alike host or plain http accepted, and a download sent with no token (Slack answers a
// login page, never the image).
test('slackFiles sends the bot token only to the Slack file host, follows no redirect, and refuses any other URL', async () => {
  const f = fakeFetch();
  const files = slackFiles({ token: TOKEN, apiUrl: 'https://slack.com/api/', fetch: f });
  const buf = await files.download({ url_private_download: 'https://files.slack.com/files-pri/T0A-F1/download/screen.png' });
  assert.ok(buf.equals(PNG));
  assert.equal(f.calls[0].url, 'https://files.slack.com/files-pri/T0A-F1/download/screen.png');
  assert.deepEqual(f.calls[0].init.headers, { Authorization: `Bearer ${TOKEN}` });
  assert.equal(f.calls[0].init.redirect, 'error');
  for (const url of ['https://files.slack.com.example.invalid/x.png', 'http://files.slack.com/x.png', 'https://example.invalid/x.png', '', 'not a url']) {
    await assert.rejects(files.download({ url_private_download: url }), undefined, url);
  }
  // a fake Slack on this machine: its own origin only
  const local = slackFiles({ token: TOKEN, apiUrl: 'http://127.0.0.1:4567/api/', fetch: f });
  await local.download({ url_private: 'http://127.0.0.1:4567/files/F1/screen.png' });
  await assert.rejects(local.download({ url_private: 'http://127.0.0.1:9999/files/F1/screen.png' }));
  await assert.rejects(slackFiles({ token: '', apiUrl: 'https://slack.com/api/', fetch: f }).download({ url_private: 'https://files.slack.com/x.png' }));
  assert.equal(f.calls.length, 2, 'no request for a refused URL');
});

// Catches: a download read to its end before the size check (a huge file held in memory), and an error status (a 404, a
// login page with an error code) read as the file.
test('slackFiles stops reading just past 5 MB and refuses an error status', async () => {
  let pulled = 0;
  const MB = 1024 * 1024;
  const endless = () => new Response(new ReadableStream({ pull(c) { pulled += 1; c.enqueue(new Uint8Array(MB)); if (pulled >= 50) c.close(); } }));
  const big = await slackFiles({ token: TOKEN, apiUrl: 'https://slack.com/api/', fetch: fakeFetch(endless) }).download({ url_private: 'https://files.slack.com/big.png' });
  assert.ok(big.length > MAX_BYTES && big.length <= MAX_BYTES + MB, String(big.length));
  assert.ok(pulled <= 8, `read ${pulled} chunks of 1 MB`);
  await assert.rejects(slackFiles({ token: TOKEN, apiUrl: 'https://slack.com/api/', fetch: fakeFetch(() => new Response('no', { status: 404 })) }).download({ url_private: 'https://files.slack.com/x.png' }), /404/);
});
