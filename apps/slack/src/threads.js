'use strict';
// threads.js: the thread records (batch 15, apps/slack/DESIGN.md). A thread is keyed by team id, channel and the
// thread's root ts, and holds its messages in order: what the asker and anyone else in the thread wrote (after protect(),
// with the Slack user id) and what a person posted after review. One JSON file per thread under <state folder>/threads, mode 0600, the folder 0700.

const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

const SLACK_ID = /^[A-Z0-9]{2,32}$/;
const TS = /^[0-9]{1,12}\.[0-9]{1,8}$/;

function threadKey({ teamId, channel, threadTs } = {}) {
  if (!SLACK_ID.test(String(teamId)) || !SLACK_ID.test(String(channel)) || !TS.test(String(threadTs))) {
    throw new Error('a thread key needs a team id and a channel id (capital letters and digits) and a Slack ts');
  }
  return `${teamId}:${channel}:${threadTs}`;
}

// A private folder and a private file, written whole or not at all (a new 0600 file, then a rename over the old one).
function privateDir(dir) {
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  if (process.platform !== 'win32') fs.chmodSync(dir, 0o700);
  return dir;
}
function writePrivate(file, value) {
  privateDir(path.dirname(file));
  const tmp = `${file}.${process.pid}.${crypto.randomBytes(4).toString('hex')}.tmp`;
  fs.writeFileSync(tmp, `${JSON.stringify(value, null, 2)}\n`, { mode: 0o600, flag: 'wx' });
  fs.renameSync(tmp, file);
}
function readJson(file) {
  try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch (e) { if (e.code === 'ENOENT') return null; throw e; }
}

class ThreadStore {
  constructor(stateDir) { this.dir = path.join(stateDir, 'threads'); }

  file(key) {
    const [teamId, channel, threadTs] = String(key).split(':');
    return path.join(this.dir, `${threadKey({ teamId, channel, threadTs }).replace(/:/g, '-')}.json`);
  }

  get(key) { return readJson(this.file(key)); }

  append(key, kind, { ts = null, user = null, text = '' } = {}) {
    const record = this.get(key) || { key, messages: [] };
    record.messages.push({ kind, ts, user, text: String(text), at: new Date().toISOString() });
    writePrivate(this.file(key), record);
    return record;
  }

  appendAsker(key, msg) { return this.append(key, 'asker', msg); }

  appendPosted(key, msg) { return this.append(key, 'posted', msg); }
}

module.exports = { threadKey, ThreadStore, writePrivate, readJson };
