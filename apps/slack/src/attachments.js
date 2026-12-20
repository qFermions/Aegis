'use strict';
// attachments.js: the images in a Slack message, saved for one turn (apps/slack/DESIGN.md).
//
// fetchImages(files, client, destDir) -> [{ name, path, mimetype, bytes }], one record per saved image, with the files
// not saved listed on the array as .skipped: [{ name, reason }]. Only PNG, JPEG, GIF and WebP are saved, known by their
// first bytes (the name and Slack's mimetype only decide whether a file is worth downloading), at most 5 MB each and 4
// per message. A file is fetched only through client.download(file) -> Buffer, written into destDir (made if missing,
// mode 0700) under a safe name of its own (1-screen.png), mode 0600, never over an existing file. The caller makes a
// fresh destDir for the turn and removes it after.
// The app's client is slackFiles({ token, apiUrl, fetch }): Slack's file download, reading at most MAX_BYTES + 1 bytes.

const fs = require('node:fs');
const path = require('node:path');

const MAX_BYTES = 5 * 1024 * 1024;
const MAX_IMAGES = 4;
const CLAIMED = /\.(?:png|jpe?g|gif|webp)$/i;
const CLAIMED_TYPE = /^image\/(?:png|jpe?g|gif|webp)$/i;
const PNG_MAGIC = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

// The kind of image the bytes are, or null.
function kindOf(buf) {
  if (buf.length >= 8 && buf.subarray(0, 8).equals(PNG_MAGIC)) return { mimetype: 'image/png', ext: 'png' };
  if (buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return { mimetype: 'image/jpeg', ext: 'jpg' };
  if (buf.length >= 6 && /^GIF8[79]a$/.test(buf.toString('latin1', 0, 6))) return { mimetype: 'image/gif', ext: 'gif' };
  if (buf.length >= 12 && buf.toString('latin1', 0, 4) === 'RIFF' && buf.toString('latin1', 8, 12) === 'WEBP') return { mimetype: 'image/webp', ext: 'webp' };
  return null;
}

// "1-screen.png": the number, then the name's last part with only letters, digits, _ and -, then the checked type.
function safeName(name, n, ext) {
  const base = path.basename(name).replace(/\.[A-Za-z0-9]{1,5}$/, '').replace(/[^A-Za-z0-9_-]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 60);
  return `${n}-${base || 'image'}.${ext}`;
}

async function fetchImages(files, client, destDir) {
  const saved = [];
  const skipped = [];
  for (const file of Array.isArray(files) ? files : []) {
    const name = file && typeof file.name === 'string' && file.name ? file.name.slice(0, 100) : '(no name)';
    const skip = (reason) => skipped.push({ name, reason });
    if (!file || typeof file !== 'object') { skip('not a file'); continue; }
    if (!CLAIMED.test(name) && !CLAIMED_TYPE.test(String(file.mimetype))) { skip('not an image (by its name and type), so it was not downloaded'); continue; }
    if (saved.length >= MAX_IMAGES) { skip(`only ${MAX_IMAGES} images are read per message`); continue; }
    if (Number(file.size) > MAX_BYTES) { skip('over 5 MB, so it was not downloaded'); continue; }
    let buf;
    try { buf = await client.download(file); } catch { skip('the download failed'); continue; }
    if (!Buffer.isBuffer(buf)) { skip('the download returned no bytes'); continue; }
    if (buf.length > MAX_BYTES) { skip('over 5 MB'); continue; }
    const kind = kindOf(buf);
    if (!kind) { skip('not a PNG, JPEG, GIF or WebP image by its first bytes'); continue; }
    fs.mkdirSync(destDir, { recursive: true, mode: 0o700 });
    const target = path.join(destDir, safeName(name, saved.length + 1, kind.ext));
    try { fs.writeFileSync(target, buf, { flag: 'wx', mode: 0o600 }); } catch { skip('a file of that name is already in the folder'); continue; }
    saved.push({ name, path: target, mimetype: kind.mimetype, bytes: buf.length });
  }
  saved.skipped = skipped;
  return saved;
}

// slackFiles({ token, apiUrl, fetch }) -> { download(file) -> Buffer }: Slack's file download (Bolt's Web API client has
// none). The file's url_private_download (else url_private) is fetched with the bot token only when it is on the file host
// of the Slack the app's client talks to: files.slack.com for slack.com, else the API's own origin (a fake Slack on this
// machine). No redirect is followed, so the token never goes to another host, and reading stops just past MAX_BYTES, so
// fetchImages refuses the file as over 5 MB without the rest being held in memory.
function slackFiles({ token, apiUrl, fetch: fetchFn = globalThis.fetch }) {
  const api = new URL(apiUrl);
  const allowed = (u) => u.origin === api.origin || (api.origin === 'https://slack.com' && u.origin === 'https://files.slack.com');
  return {
    async download(file) {
      const url = new URL(String(file.url_private_download || file.url_private || ''));
      if (!allowed(url)) throw new Error('the file URL is not on the Slack file host');
      if (!token) throw new Error('no bot token to download with');
      const res = await fetchFn(url, { headers: { Authorization: `Bearer ${token}` }, redirect: 'error' });
      if (!res.ok) throw new Error(`the download answered ${res.status}`);
      const chunks = [];
      let n = 0;
      for await (const chunk of res.body) {
        chunks.push(chunk);
        n += chunk.length;
        if (n > MAX_BYTES) break;
      }
      return Buffer.concat(chunks);
    },
  };
}

module.exports = { fetchImages, slackFiles, MAX_BYTES, MAX_IMAGES };
