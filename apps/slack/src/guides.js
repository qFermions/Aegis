'use strict';
// guides.js: the customer's own guides, searched for a turn (apps/slack/DESIGN.md).
//
// guidesFor(customer) -> { find(words, { max }) -> [{ path, excerpt }] }. Only markdown and text pages are read, and
// only inside the customer's guidesDir: the real path of every page must sit inside the real path of the folder, so a
// link out of it (relative with "..", absolute, or a linked folder) is never followed to another customer's page. A
// link that stays inside is read once, under the page's own path. A page with more than one name (a hard link, which no
// real path tells apart) is skipped, even in its owner's folder. path is relative to the folder, so no local path
// reaches the prompt. Pages are data: this module only reads and quotes them, and nothing in their text changes what
// it does. An empty, missing or unset folder gives an empty list.
// shortcut: a word count over at most 500 pages of 256 KB, 8 folders deep; use an index if a customer's folder grows.

const fs = require('node:fs');
const path = require('node:path');

const TEXT = /\.(?:md|markdown|txt)$/i;
const MAX_PAGES = 500;
const MAX_DEPTH = 8;
const MAX_BYTES = 256 * 1024;
const EXCERPT = 240;

// a file's or folder's identity, its device and inode, following links (breaker r3 W1); null when it cannot be read, or
// on a volume that gives no inode (0), where it would name every file alike
const idOf = (p) => { try { const s = fs.statSync(p, { bigint: true }); return s.ino ? `${s.dev}:${s.ino}` : null; } catch { return null; } };

function realFolder(dir) {
  if (typeof dir !== 'string' || !dir) return null;
  try {
    const real = fs.realpathSync(dir);
    return fs.statSync(real).isDirectory() ? real : null;
  } catch {
    return null;
  }
}

// Every page under root as { rel, real }. Only real folders are walked (a linked folder is not one); a page that is a
// link counts only when its real path sits inside root, and real files come before links so a page keeps its own path.
// breaker r4 F3: refuse maps a folder's identity to what it is (another customer's guides or company folder, the state
// folder); one moved into the guides after load is refused when walked, naming the customer
function pagesUnder(root, refuse = new Map(), who = 'this customer') {
  const out = [];
  const seen = new Set();
  const walk = (dir, rel, depth) => {
    let entries;
    try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch { return; }
    entries.sort((x, y) => (x.isSymbolicLink() - y.isSymbolicLink()) || (x.name < y.name ? -1 : 1));
    for (const e of entries) {
      if (out.length >= MAX_PAGES) return;
      const relPath = rel ? `${rel}/${e.name}` : e.name;
      const full = path.join(dir, e.name);
      if (e.isDirectory()) {
        const what = refuse.get(idOf(full));
        if (what) throw new Error(`the guides folder of ${who} holds ${what}, moved in after load; restart the app to check it again`);
        if (depth < MAX_DEPTH) walk(full, relPath, depth + 1);
        continue;
      }
      if (!TEXT.test(e.name) || !(e.isFile() || e.isSymbolicLink())) continue;
      let real;
      try { real = fs.realpathSync(full); } catch { continue; }
      if (!real.startsWith(root + path.sep) || seen.has(real)) continue;
      seen.add(real);
      out.push({ rel: relPath, real });
    }
  };
  walk(root, '', 0);
  return out;
}

// The text from the start of the line holding the first hit, whitespace collapsed, at most EXCERPT characters.
function excerptAt(text, at) {
  const start = text.lastIndexOf('\n', at) + 1;
  const flat = text.slice(start, start + EXCERPT * 3).replace(/\s+/g, ' ').trim();
  return flat.length > EXCERPT ? `${flat.slice(0, EXCERPT)}...` : flat;
}

function guidesFor(customer) {
  const dir = customer ? customer.guidesDir : undefined;
  return Object.freeze({
    find(words, { max = 3 } = {}) {
      const terms = [...new Set((Array.isArray(words) ? words : [words]).filter((w) => typeof w === 'string').map((w) => w.trim().toLowerCase()).filter((w) => w.length >= 2))];
      const limit = Number.isInteger(max) ? Math.min(Math.max(max, 1), 10) : 3;
      const root = terms.length ? realFolder(dir) : null;
      if (!root) return [];
      // breaker r3 W4: the folder is resolved at each search, so one replaced after load (a link to another customer's
      // folder, another folder moved into its place) is refused when its identity is not the one loadConfig recorded.
      // shortcut: checked once, before the walk; a link swapped in during one search is still caught (each page's real path
      // must sit under root), a folder moved into place during one search is not; check each folder walked if that matters.
      if (customer.guidesId && idOf(root) !== customer.guidesId) throw new Error(`the guides folder of ${customer.id} is not the folder loaded with the config (replaced or moved after load); restart the app to check it again`);
      // breaker r4 F3: the identities loadConfig recorded: pages never quoted (every directory, devices and config file)
      // and folders refused (another customer's guides or company folder, the state folder)
      const skip = new Set(customer.guidesSkip || []);
      const scored = [];
      for (const page of pagesUnder(root, new Map(customer.guidesRefuse || []), customer.id)) {
        let text;
        try {
          const stat = fs.statSync(page.real, { bigint: true });
          if (skip.has(`${stat.dev}:${stat.ino}`)) continue;
          // breaker r2 A4: a page with a second name (a hard link) may be another customer's page or a file every session
          // is denied, and its real path is the name it was reached by; skipped here, where it is read, so a link made
          // after load is caught too
          if (!stat.isFile() || stat.size > MAX_BYTES || stat.nlink > 1) continue;
          text = fs.readFileSync(page.real, 'utf8');
        } catch { continue; }
        const lower = text.toLowerCase();
        const hits = terms.filter((t) => lower.includes(t));
        if (hits.length) scored.push({ path: page.rel, score: hits.length, at: Math.min(...hits.map((t) => lower.indexOf(t))), text });
      }
      scored.sort((x, y) => (y.score - x.score) || (x.path < y.path ? -1 : 1));
      return scored.slice(0, limit).map((s) => ({ path: s.path, excerpt: excerptAt(s.text, s.at) }));
    },
  });
}

module.exports = { guidesFor, idOf };
