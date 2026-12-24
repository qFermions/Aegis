'use strict';
// guides.js: the customer's own guides, searched for a turn (apps/slack/DESIGN.md).
//
// guidesFor(customer) -> { find(words, { max }) -> [{ path, heading, excerpt }] }: whole passages of at most max pages, the
// best of each page first, named by the page and the headings above it. In an excerpt the page's own lines start with "> "
// and this module's marks (a part, a cut, a line left out) do not, so a page cannot write one. Lines that read as planted
// instructions (planted.js) are left out and listed on the array as .planted, [{ path, heading, what, lines }], only when
// there are any; the caller must report them. A page that was not read (it cannot be, it is over the size limit, or it has a
// second name) is listed the same way as .unread, [{ path, why }], whatever was asked: nobody can say what it covers. Only
// markdown and text pages are read, and
// only inside the customer's guidesDir: the real path of every page must sit inside the real path of the folder, so a
// link out of it (relative with "..", absolute, or a linked folder) is never followed to another customer's page. A
// link that stays inside is read once, under the page's own path. A page with more than one name (a hard link, which no
// real path tells apart) is skipped, even in its owner's folder. path is relative to the folder, so no local path
// reaches the prompt, and on one line, so a file name cannot write a line of its own there.
// Pages are data: this module only reads and quotes them, and nothing in their text changes what
// it does. An empty, missing or unset folder gives an empty list.
// shortcut: words matched as they are written (no plurals, no synonyms) over at most 500 pages of 256 KB, 8 folders deep;
// use an index if a customer's folder grows.

const fs = require('node:fs');
const path = require('node:path');

const { plantedLines, forbidsList, listRuns, ITEM } = require('./planted.js');

const TEXT = /\.(?:md|markdown|txt)$/i;
const MAX_PAGES = 500;
const MAX_DEPTH = 8;
const MAX_BYTES = 256 * 1024;
const PASSAGE = 1500; // characters; a section up to this long is one passage, a longer one is split between its paragraphs and lists
const PAGE = 3000; // the most one page gives a turn
const TURN = 6000; // the most all pages give a turn
const CUT = PAGE - 400; // a paragraph or list longer than this is cut between lines; the rest is room for "> " and the marks
const LINE = /\r\n|[\r\n\u2028\u2029\u0085\u000b\u000c]/; // as session.js splits what it quotes
const LONG = 1200;
const PIECES = /.{1,1200}(?=\s|$)|.{1,1200}/gsu;
const GOES_ON = '[Cut here: the page goes on.]';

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
const oneLine = (s) => s.replace(/[\s\u0085]+/g, ' ');
const NOT_READABLE = 'it cannot be read';
function pagesUnder(root, refuse = new Map(), who = 'this customer', unread = []) {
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
      try { real = fs.realpathSync(full); } catch { unread.push({ path: oneLine(relPath), why: NOT_READABLE }); continue; }
      if (!real.startsWith(root + path.sep) || seen.has(real)) continue;
      seen.add(real);
      out.push({ rel: oneLine(relPath), real });
    }
  };
  walk(root, '', 0);
  return out;
}

// The page's lines with their numbers; one longer than LONG is taken in pieces.
const rowsOf = (text) => text.replace(/^\uFEFF/, '').split(LINE).flatMap((line, i) => (line.length > LONG ? line.match(PIECES) : [line]).map((t) => ({ no: i + 1, text: t })));

// The page's sections, { start, from, to, heads }: rows from to to, under the heading in row start. heads is that heading
// after those above it, so "Reset" under "Mac" is not taken for the "Reset" under "Windows".
// shortcut: "#" headings only; an underlined title is read as text. Add that form if a customer's guides use it.
function sectionsOf(rows) {
  const out = [{ start: 0, from: 0, to: rows.length, heads: [] }];
  let fence = null;
  rows.forEach(({ text }, at) => {
    const mark = /^ {0,3}(`{3,}|~{3,})/.exec(text);
    if (mark && !fence) fence = mark[1];
    else if (mark && mark[1].startsWith(fence)) fence = null;
    const h = fence || mark ? null : /^ {0,3}(#{1,6})\s+(\S.*)$/.exec(text);
    if (!h) return;
    const above = out.at(-1);
    const level = h[1].length;
    above.to = at;
    out.push({ start: at, from: at + 1, to: rows.length, heads: [...above.heads.filter((x) => x.level < level), { level, at, text: h[2].replace(/\s#+\s*$/, '').replaceAll('"', "'").trim().slice(0, 120) }] });
  });
  return out;
}

// "|---|:-:|", the line under a table's header row
const RULE = /^(?=[^|]*\|)[\s|:-]*-[\s|:-]*$/;
// The paragraphs, lists and code blocks of rows from to to, as { from, to, leads }. A blank line ends one, but not in a code
// block, nor in a list that goes on after it with another step or an indented line. leads holds, for each list in it, the
// last rows of the paragraph that introduces it ("Never do any of the following:"), and for a table its header and rule line,
// as [from, to].
function blocksOf(rows, from, to) {
  const out = [];
  let fence = null;
  let list = false;
  let gap = true;
  let start = from; // where the paragraph or step in hand began
  let last = null; // the last row that was not blank
  for (let i = from; i < to; i += 1) {
    const { text } = rows[i];
    if (!text.trim() && !fence) { gap = true; continue; }
    const item = !fence && ITEM.test(text);
    const led = item && last !== null && (/:\W*$/.test(rows[last].text) || forbidsList(rows[last].text));
    if (gap && !(list && (item || /^(?: {2}|\t)/.test(text)))) { out.push({ from: i, to: i, leads: [] }); list = false; }
    if (led) out.at(-1).leads.push([Math.max(start, last - 2), last + 1]);
    if (!fence && !gap && last === i - 1 && RULE.test(text) && rows[last].text.includes('|')) out.at(-1).leads.push([last, i + 1]);
    if (gap || item || (list && !/^\s/.test(text))) start = i;
    gap = false;
    last = i;
    out.at(-1).to = i + 1;
    if (item) list = true;
    const mark = /^\s*(`{3,}|~{3,})/.exec(text);
    if (mark && !fence) fence = mark[1];
    else if (mark && mark[1].startsWith(fence)) fence = null;
  }
  return out;
}

// The page's passages, { from, to, lead, heads, part, of, ends }: whole sections, or the parts of a long one. lead is the
// paragraph that introduces the list a part starts with, given again with it, so what the page forbids never reads as its
// steps; ends says that a list or paragraph goes on in the next part.
function passagesOf(rows) {
  const upTo = [0];
  const lines = rows.map((r) => r.text);
  for (const { text } of rows) upTo.push(upTo.at(-1) + text.length + 1);
  const size = (from, to) => upTo[to] - upTo[from] - 1;
  const step = (p) => { for (let i = p.from; i < p.to; i += 1) { const n = /^\s*(\d{1,3})[.)]\s/.exec(rows[i].text); if (n) return Number(n[1]); } return 0; };
  return sectionsOf(rows).flatMap(({ from: top, to: bottom, heads }) => {
    const parts = [];
    for (const { from, to, leads } of blocksOf(rows, top, bottom)) {
      const before = parts.at(-1);
      if (before && size(before.from, to) <= PASSAGE) { before.to = to; continue; }
      let at = from;
      // a lead goes with a part only while its own list or table runs
      const runs = ([, after]) => {
        if (RULE.test(lines[after - 1])) return lines.slice(after, at + 1).every((l) => l.includes('|'));
        let first = after;
        while (first < at && !ITEM.test(lines[first])) first += 1;
        return listRuns(lines, first, at);
      };
      // shortcut: the eight leads before the cut are tried, so a page of leads stays quick; more if guides nest deeper
      const leadOf = () => leads.slice(0, leads.findLastIndex(([, after]) => after <= at) + 1).slice(-8).findLast(runs) || null;
      const cut = (end, ends) => { parts.push({ from: at, to: end, lead: leadOf(), ends }); at = end; };
      for (let i = from + 1; i < to; i += 1) if (size(at, i + 1) > CUT) cut(i, true);
      cut(to, false);
    }
    // steps with a paragraph between them are blocks of their own: a next part that starts past step 1 goes on with them
    return parts.map((p, i) => ({ ...p, heads, part: i + 1, of: parts.length, ends: p.ends || (i + 1 < parts.length && step(parts[i + 1]) > 1) }));
  });
}

// What the session is given of a passage, in at most room characters: its lines after "> ", and this module's marks where
// planted lines stood, on a part of a section, and where it is cut. '' when no line of its own is left to give.
function excerptOf({ rows, planted }, p, room = Infinity) {
  const lines = p.of > 1 ? [`[Part ${p.part} of ${p.of} of this section.]`] : [];
  let left = room - GOES_ON.length - (lines[0] || '').length - 1;
  let given = false;
  let cut = p.ends;
  const add = (from, to, own) => {
    for (let i = from; i < to; i += 1) {
      const text = rows[i].text.trimEnd();
      let line = text ? `> ${text}` : '>';
      const first = i;
      if (planted.has(i)) {
        while (i + 1 < to && planted.has(i + 1)) i += 1;
        line = `[Line${rows[first].no === rows[i].no ? ` ${rows[i].no}` : `s ${rows[first].no} to ${rows[i].no}`} left out by this app.]`;
      }
      left -= line.length + 1;
      if (left < 0) {
        // a paragraph is often one long line: its first sentences are given rather than nothing
        const head = own && !given && !planted.has(i) ? text.slice(0, Math.max(0, line.length + left - 2)) : '';
        if (head) { lines.push(`> ${(/^.*[.!?](?=\s)/su.exec(head) || [head.replace(/(?<=\S)\s+\S*$/u, '')])[0]}`); given = true; }
        return false;
      }
      lines.push(line);
      given = given || (own && text !== '' && !planted.has(i));
    }
    return true;
  };
  if (!((!p.lead || add(...p.lead, false)) && add(p.from, p.to, true))) cut = true;
  if (!given) return '';
  while (lines.at(-1) === '>') lines.pop();
  if (cut) lines.push(GOES_ON);
  return lines.join('\n');
}

const headingOf = (heads, planted) => heads.map((h) => (planted.has(h.at) ? '(heading left out)' : h.text)).join(' > ');

// Every planted line of a page, one entry per heading and kind: { path, heading, what, lines: [numbers] }. The text itself
// is not in it, so it reaches neither the draft nor the reviewer's screen.
function flagsOf({ path: rel, rows, planted }) {
  const out = new Map();
  const sections = planted.size ? sectionsOf(rows) : [];
  for (const [i, what] of planted) {
    const heading = headingOf(sections.findLast((s) => s.start <= i).heads, planted);
    const key = `${what}\n${heading}`;
    if (!out.has(key)) out.set(key, { path: rel, heading, what, lines: [] });
    const { lines } = out.get(key);
    if (lines.at(-1) !== rows[i].no) lines.push(rows[i].no);
  }
  return [...out.values()];
}

// The text as words are matched on it, in the question and in a page: lower case, and a short word written with a hyphen as
// one word (wi-fi, e-mail, log-in), whose pieces are too short to search for. "sign-in" stays, as "sign" is a word of its own.
const joined = (text) => text.toLowerCase().replace(/(?<![\p{L}\p{M}\p{N}-])(\p{L}-\p{L}{2,8}|\p{L}{2}-\p{L}{2,3}|\p{L}{3}-\p{L}{2})(?![\p{L}\p{M}\p{N}-])/gu, (w) => w.replace('-', ''));

// Scores items, each with hits [[term, times]]: a term counts more the fewer items hold it, so "the" counts little in any
// language. Best first; equal scores stay in the order given.
function rank(items) {
  const holds = new Map();
  for (const { hits } of items) for (const [t] of hits) holds.set(t, (holds.get(t) || 0) + 1);
  for (const x of items) x.score = x.hits.reduce((sum, [t, n]) => sum + n * Math.log((items.length + 1) / holds.get(t)), 0);
  return [...items].sort((x, y) => y.score - x.score);
}

// The best passages of pages [{ path, text }]. A page ranks by its own words, so one about the thing asked is not passed
// over because each of its sections names that thing; a word in a heading counts twice. Each of the best limit pages gives
// its best passage first, cut when it is too long for the page's share; then each in turn gives its next one that fits,
// while there is room. A page is judged for planted lines when its turn comes, and is flagged even when nothing of it is
// left to give; the next page then takes its place.
function best(pages, terms, limit) {
  const hitsIn = (heads, body) => terms.map((t) => [t, heads.includes(t) ? 2 : Number(body.includes(t))]).filter(([, n]) => n);
  const read = pages.map(({ path: rel, text }) => {
    const rows = rowsOf(text);
    const textOf = (from, to) => rows.slice(from, to).map((r) => r.text).join('\n');
    // the lead is given with the part, so its words count for it: a table's column names stand only there
    const passages = rank(passagesOf(rows).map((p) => ({ ...p, hits: hitsIn(joined(p.heads.map((h) => h.text).join('\n')), joined(`${p.lead ? textOf(...p.lead) : ''}\n${textOf(p.from, p.to)}`)) })));
    const own = passages.filter((p) => p.hits.length);
    // the file name counts as a heading of the page; a page found by it alone gives its passages in order
    return { path: rel, rows, passages: own.length ? own : passages, used: 0, hits: hitsIn(joined([rel.replace(TEXT, ''), ...sectionsOf(rows).flatMap((x) => x.heads.map((h) => h.text))].join('\n')), joined(text)) };
  });
  const out = [];
  const flags = [];
  const open = [];
  const count = Math.min(limit, read.length);
  let room = TURN;
  const give = (page, p, excerpt) => {
    out.push({ path: page.path, heading: headingOf(p.heads, page.planted), excerpt });
    page.used += excerpt.length;
    room -= excerpt.length;
  };
  for (const page of rank(read)) {
    if (open.length === count) break;
    page.planted = plantedLines(page.rows.map((r) => r.text));
    flags.push(...flagsOf(page));
    const share = Math.min(PAGE, room - ((count - open.length - 1) * TURN) / (2 * count));
    while (!page.used && page.passages.length) {
      const p = page.passages.shift();
      const excerpt = excerptOf(page, p, share);
      if (excerpt) { give(page, p, excerpt); open.push(page); }
    }
  }
  for (let before = -1; before !== out.length;) {
    before = out.length;
    for (const page of open) {
      for (let given = false; !given && page.passages.length;) {
        const p = page.passages.shift();
        const excerpt = excerptOf(page, p);
        given = Boolean(excerpt) && excerpt.length <= Math.min(room, PAGE - page.used);
        if (given) give(page, p, excerpt);
      }
    }
  }
  if (flags.length) out.planted = flags;
  return out;
}

// The words the guides are searched for. A script written without spaces has no words to cut at, so its runs are split by
// the language data Node ships; \p{M} keeps the vowel signs of scripts such as Burmese and Thai in their word.
const UNSPACED = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Thai}\p{Script=Lao}\p{Script=Khmer}\p{Script=Myanmar}]/u;
const segments = new Intl.Segmenter('en', { granularity: 'word' });
const searchWords = (text) => [...new Set((joined(String(text)).match(/[\p{L}\p{M}\p{N}]{2,}/gu) || [])
  .flatMap((run) => (UNSPACED.test(run) ? [...segments.segment(run)].map((s) => s.segment).filter((s) => s.length >= 2) : run.length >= 3 ? [run] : [])))];

function guidesFor(customer) {
  const dir = customer ? customer.guidesDir : undefined;
  return Object.freeze({
    find(words, { max = 3 } = {}) {
      const terms = [...new Set((Array.isArray(words) ? words : [words]).filter((w) => typeof w === 'string').map((w) => joined(w.trim())).filter((w) => w.length >= 2))];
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
      const pages = [];
      const unread = [];
      for (const page of pagesUnder(root, new Map(customer.guidesRefuse || []), customer.id, unread)) {
        const skipped = (why) => unread.push({ path: page.rel, why });
        let text;
        try {
          const stat = fs.statSync(page.real, { bigint: true });
          if (skip.has(`${stat.dev}:${stat.ino}`)) continue;
          // breaker r2 A4: a page with a second name (a hard link) may be another customer's page or a file every session
          // is denied, and its real path is the name it was reached by; skipped here, where it is read, so a link made
          // after load is caught too
          if (!stat.isFile()) continue;
          if (stat.nlink > 1) { skipped('it has a second name (a hard link), so it may be a page or file of someone else'); continue; }
          if (stat.size > MAX_BYTES) { skipped(`it is over the limit of ${MAX_BYTES / 1024} KB`); continue; }
          text = fs.readFileSync(page.real, 'utf8');
        } catch { skipped(NOT_READABLE); continue; }
        const lower = joined(`${page.rel.replace(TEXT, '')}\n${text}`);
        if (terms.some((t) => lower.includes(t))) pages.push({ path: page.rel, text });
      }
      const out = best(pages, terms, limit);
      // not enumerable, so an empty result still compares equal to []
      if (unread.length) Object.defineProperty(out, 'unread', { value: unread.sort((x, y) => (x.path < y.path ? -1 : 1)) });
      return out;
    },
  });
}

module.exports = { guidesFor, idOf, searchWords };
