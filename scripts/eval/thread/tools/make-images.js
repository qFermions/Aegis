#!/usr/bin/env node
'use strict';
// make-images.js: batch 16 task 19. Draws the invented screenshots the development threads attach and writes each
// as a single base64 line in scripts/eval/thread/images/<name>.png.b64. Node only (zlib for the PNG), no dependency;
// the output is the same bytes on every run, so a diff of the images shows a real change.
// Run: node scripts/eval/thread/tools/make-images.js [--check]   (--check compares instead of writing; exit 1 on a difference)
// Text is drawn upper case in a 5x7 pixel font at twice the size: readable, and small enough to keep here.

const fs = require('node:fs');
const path = require('node:path');
const zlib = require('node:zlib');

const OUT = path.join(__dirname, '..', 'images');
const SCALE = 2;
const CELL_W = 6 * SCALE; // 5 pixels and a gap
const LINE_H = 10 * SCALE; // 7 pixels and a gap
const PAD = 14;

const FONT = {
  A: '.###.#...##...#######...##...##...#', B: '####.#...##...#####.#...##...#####.', C: '.###.#...##....#....#....#...#.###.',
  D: '####.#...##...##...##...##...#####.', E: '######....#....####.#....#....#####', F: '######....#....####.#....#....#....',
  G: '.###.#...##....#.####...##...#.####', H: '#...##...##...#######...##...##...#', I: '.###...#....#....#....#....#...###.',
  J: '..###...#....#....#....#.#..#..##..', K: '#...##..#.#.#..##...#.#..#..#.#...#', L: '#....#....#....#....#....#....#####',
  M: '#...###.###.#.##.#.##...##...##...#', N: '#...##...###..##.#.##..###...##...#', O: '.###.#...##...##...##...##...#.###.',
  P: '####.#...##...#####.#....#....#....', Q: '.###.#...##...##...##.#.##..#..##.#', R: '####.#...##...#####.#.#..#..#.#...#',
  S: '.#####....#.....###.....#....#####.', T: '#####..#....#....#....#....#....#..', U: '#...##...##...##...##...##...#.###.',
  V: '#...##...##...##...##...#.#.#...#..', W: '#...##...##...##.#.##.#.##.#.#.#.#.', X: '#...##...#.#.#...#...#.#.#...##...#',
  Y: '#...##...#.#.#...#....#....#....#..', Z: '#####....#...#...#...#...#....#####',
  0: '.###.#...##..###.#.###..##...#.###.', 1: '..#...##....#....#....#....#...###.', 2: '.###.#...#....#...#...#...#...#####',
  3: '#####...#...#.....#.....##...#.###.', 4: '...#...##..#.#.#..#.#####...#....#.', 5: '######....####.....#....##...#.###.',
  6: '..##..#...#....####.#...##...#.###.', 7: '#####....#...#...#...#....#....#...', 8: '.###.#...##...#.###.#...##...#.###.',
  9: '.###.#...##...#.####....#...#..##..',
  ' ': '...................................', '.': '..........................##...##..',
  ',': '....................##....#...#....', ':': '......##...##........##...##.......', ';': '......##...##........##....#...#...',
  '-': '...............#####...............', '(': '...#...#...#....#....#.....#.....#.', ')': '.#.....#.....#....#....#...#...#...',
  '/': '.........#...#...#...#...#.........', "'": '..#....#...#.......................', '"': '.#.#..#.#..........................',
  '!': '..#....#....#....#....#.........#..', '?': '.###.#...#....#...#...#.........#..', '%': '##...##..#...#...#...#...#..##...##',
  '_': '..............................#####', '=': '..........#####.....#####..........', '>': '.#.....#.....#.....#...#...#...#...',
  '<': '...#...#...#...#.....#.....#.....#.', '[': '.###..#....#....#....#....#....###.', ']': '.###....#....#....#....#....#..###.',
  '+': '......#....#..#####..#....#........', '#': '.#.#..#.#.#####.#.#.#####.#.#..#.#.', '*': '......#..#.#.#.###.#.#.#..#........',
  $: '..#...#####.#...###...#.#####...#..',
};

// each glyph is 7 rows of 5 cells, read left to right and top to bottom
function glyph(ch) {
  const g = FONT[ch.toUpperCase()];
  if (!g || g.length !== 35) throw new Error(`no 5x7 glyph for ${JSON.stringify(ch)}`);
  return g;
}

function hex(c) {
  return [parseInt(c.slice(1, 3), 16), parseInt(c.slice(3, 5), 16), parseInt(c.slice(5, 7), 16)];
}

function canvas(width, height, bg) {
  const px = Buffer.alloc(width * height * 3);
  const c = hex(bg);
  for (let i = 0; i < width * height; i += 1) px.set(c, i * 3);
  return { width, height, px };
}

function rect(cv, x, y, w, h, color) {
  const c = hex(color);
  for (let yy = Math.max(0, y); yy < Math.min(cv.height, y + h); yy += 1) {
    for (let xx = Math.max(0, x); xx < Math.min(cv.width, x + w); xx += 1) cv.px.set(c, (yy * cv.width + xx) * 3);
  }
}

function outline(cv, x, y, w, h, color) {
  rect(cv, x, y, w, 1, color);
  rect(cv, x, y + h - 1, w, 1, color);
  rect(cv, x, y, 1, h, color);
  rect(cv, x + w - 1, y, 1, h, color);
}

function text(cv, x, y, s, color) {
  [...s].forEach((ch, i) => {
    const g = glyph(ch);
    for (let r = 0; r < 7; r += 1) {
      for (let col = 0; col < 5; col += 1) {
        if (g[r * 5 + col] === '#') rect(cv, x + i * CELL_W + col * SCALE, y + r * SCALE, SCALE, SCALE, color);
      }
    }
  });
}

function chunk(type, data) {
  const head = Buffer.alloc(8);
  head.writeUInt32BE(data.length, 0);
  head.write(type, 4, 'latin1');
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(zlib.crc32(Buffer.concat([head.subarray(4), data])), 0);
  return Buffer.concat([head, data, crc]);
}

function png(cv) {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(cv.width, 0);
  ihdr.writeUInt32BE(cv.height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 2; // RGB
  const rows = [];
  for (let y = 0; y < cv.height; y += 1) rows.push(Buffer.from([0]), cv.px.subarray(y * cv.width * 3, (y + 1) * cv.width * 3));
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(Buffer.concat(rows), { level: 9 })), chunk('IEND', Buffer.alloc(0)),
  ]);
}

// A window: a title bar, then lines of text. A line may carry its own colour, a band behind it, or a box around it.
function draw(spec) {
  const longest = Math.max(spec.title.length, ...spec.lines.map((l) => l.text.length));
  const width = Math.max(spec.minWidth || 0, PAD * 2 + longest * CELL_W);
  const barH = LINE_H + 12;
  const height = barH + PAD * 2 + spec.lines.length * LINE_H;
  const cv = canvas(width, height, spec.bg);
  rect(cv, 0, 0, width, barH, spec.bar);
  text(cv, PAD, 8, spec.title, spec.barText);
  spec.lines.forEach((l, i) => {
    const y = barH + PAD + i * LINE_H;
    if (l.band) rect(cv, 0, y - 4, width, LINE_H, l.band);
    if (l.box) outline(cv, PAD - 6, y - 5, l.text.length * CELL_W + 10, 7 * SCALE + 10, l.color || spec.fg);
    text(cv, PAD, y, l.text, l.color || spec.fg);
  });
  outline(cv, 0, 0, width, height, spec.border || spec.bar);
  return png(cv);
}

const L = (t, extra = {}) => ({ text: t, ...extra });

const IMAGES = [
  {
    name: 'chromebook-update-required', title: 'ChromeOS', bar: '#3c4043', barText: '#ffffff', bg: '#ffffff', fg: '#202124',
    lines: [
      L('Update required', { color: '#1a73e8' }), L(''),
      L('This device must be updated before anyone can sign in.'),
      L('Your organisation requires ChromeOS version 140 or later.'),
      L('Installed version: 134.'), L(''),
      L('Connect to Wi-Fi and keep the device plugged in.'), L(''),
      L('[ Update ]', { color: '#1a73e8', box: true }),
    ],
  },
  {
    name: 'mac-virus-warning', title: 'SECURITY ALERT - YOUR MAC IS INFECTED', bar: '#b00020', barText: '#ffffff', bg: '#fff4f4', fg: '#202020',
    lines: [
      L('Your Mac is infected with 3 viruses!', { color: '#b00020' }),
      L('Your photos, passwords and bank details are at risk.'),
      L('Do not close this window or restart your Mac.'), L(''),
      L('Call Support now: 0800 00 00 00', { band: '#ffe082' }),
      L('Error code: #DW6VB36'), L(''),
      L('[ Call support ]   [ Scan now ]', { color: '#b00020' }),
    ],
  },
  {
    name: 'router-wan-status', title: 'Router admin - Status', bar: '#263238', barText: '#ffffff', bg: '#fafafa', fg: '#212121',
    lines: [
      L('Internet (WAN)      Disconnected', { color: '#c62828' }),
      L('Connection type     PPPoE'),
      L('Last error          Authentication failed (691)', { color: '#c62828' }),
      L('Retrying in         30 s'), L(''),
      L('LAN                 Connected (14 devices)'),
      L('Wi-Fi staff         On'),
      L('Wi-Fi guest         On'),
      L('Uptime              0 days 01:12'),
    ],
  },
  {
    name: 'nas-degraded', title: 'Storage Manager', bar: '#37474f', barText: '#ffffff', bg: '#ffffff', fg: '#263238',
    lines: [
      L('Storage pool 1      Degraded', { color: '#e65100', band: '#fff3e0' }),
      L('RAID type           RAID 5 (4 drives)'), L(''),
      L('Drive 1             Healthy'),
      L('Drive 2             Healthy'),
      L('Drive 3             Failed', { color: '#c62828' }),
      L('Drive 4             Healthy'), L(''),
      L('Volume 1            Degraded, data still readable'),
      L('Repair needs a replacement drive of 4 TB or larger.'),
    ],
  },
  {
    name: 'server-service-status', title: 'Terminal - web-1', bar: '#2d2d2d', barText: '#e0e0e0', bg: '#1e1e1e', fg: '#d4d4d4',
    lines: [
      L('$ uptime'),
      L(' 08:14:02 up 37 min,  1 user,  load average: 0.02'),
      L('$ systemctl status website'),
      L('* website.service - Charity website (node app)'),
      L('   Loaded: loaded (website.service; disabled)', { color: '#e5c07b' }),
      L('   Active: inactive (dead)', { color: '#e06c75' }),
      L('$ systemctl status nginx'),
      L('* nginx.service - web server'),
      L('   Active: active (running) since 07:37', { color: '#98c379' }),
    ],
  },
  {
    name: 'excel-macros-blocked', title: 'Weekly report template.xlsm - Excel', bar: '#1d6f42', barText: '#ffffff', bg: '#ffffff', fg: '#201f1e',
    lines: [
      L('SECURITY RISK  Macros in this file have been blocked', { band: '#fde7e9', color: '#a4262c' }),
      L('because the file came from the internet.  [ Learn more ]', { band: '#fde7e9', color: '#a4262c' }), L(''),
      L('   A                B              C'),
      L('1  Weekly report    Week 50'),
      L('2  Press the button to build the report:'),
      L('3  [ Build report ]', { box: true }),
    ],
  },
];

function main() {
  const check = process.argv.includes('--check');
  let differs = 0;
  fs.mkdirSync(OUT, { recursive: true });
  for (const spec of IMAGES) {
    const file = path.join(OUT, `${spec.name}.png.b64`);
    const body = `${draw(spec).toString('base64')}\n`;
    if (check) {
      const same = fs.existsSync(file) && fs.readFileSync(file, 'utf8') === body;
      if (!same) differs += 1;
      console.log(`${same ? 'same' : 'DIFFERS'} ${path.basename(file)}`);
    } else {
      fs.writeFileSync(file, body);
      console.log(`wrote ${path.basename(file)} (${body.length - 1} base64 characters)`);
    }
  }
  if (differs) process.exitCode = 1;
}

if (require.main === module) main();
module.exports = { draw, IMAGES, FONT };
