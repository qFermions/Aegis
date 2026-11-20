'use strict';
// attachments.js: the images in a Slack message, saved for one turn (apps/slack/DESIGN.md).
//
// fetchImages(files, client, destDir) -> [{ name, path, mimetype, bytes }], one record per saved image, with the files
// not saved listed on the array as .skipped: [{ name, reason }]. Only PNG, JPEG, GIF and WebP are saved, known by their
// first bytes (the name and Slack's mimetype only decide whether a file is worth downloading), at most 5 MB each and 4
// per message. A file is fetched only through client.download(file) -> Buffer, written into destDir (made if missing,
// mode 0700) under a safe name of its own (1-screen.png), mode 0600, never over an existing file. The caller makes a
// fresh destDir for the turn and removes it after.
// shortcut: the 5 MB check runs on the bytes the client returns, so it guards the disk, not memory; the real Slack
// client should stop reading past 5 MB.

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

module.exports = { fetchImages, MAX_BYTES, MAX_IMAGES };
