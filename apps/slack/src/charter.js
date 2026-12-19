'use strict';
// charter.js: the auto-post switch's charter (batch 15, apps/slack/DESIGN.md). config/charter.json holds
// { "slack_auto_post": { "owner_allowed": false, "decided_by": null, "decided_on": null, "note": "..." } }.
// Posting a draft that no person approved is allowed only when owner_allowed is exactly true, decided_by is filled and
// decided_on is a calendar date written YYYY-MM-DD. A missing, unreadable or broken file refuses: the switch fails closed.

const fs = require('node:fs');
const path = require('node:path');

class AutoPostRefused extends Error {
  constructor(reason) {
    super(`auto-posting is refused: ${reason}. Every draft waits in the outbox for a person to approve it (config/charter.json).`);
    this.name = 'AutoPostRefused';
    this.reason = reason;
  }
}

const filled = (v) => typeof v === 'string' && v.trim() !== '';
// a date that exists, written YYYY-MM-DD: the pattern alone takes 2026-02-30, which Date reads as 2 March
const isDate = (v) => {
  const s = String(v).trim();
  const d = new Date(`${s}T00:00:00Z`);
  return /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(d.getTime()) && d.toISOString().startsWith(s);
};

function autoPostAllowed(repoRoot) {
  let entry;
  try {
    entry = JSON.parse(fs.readFileSync(path.join(repoRoot, 'config', 'charter.json'), 'utf8')).slack_auto_post;
  } catch (e) {
    return { allowed: false, reason: `config/charter.json cannot be read (${e.code || 'not valid JSON'})` };
  }
  if (!entry || typeof entry !== 'object') return { allowed: false, reason: 'config/charter.json has no slack_auto_post entry' };
  if (entry.owner_allowed !== true) return { allowed: false, reason: 'the owner has not allowed it (owner_allowed is not true)' };
  if (!filled(entry.decided_by) || !filled(entry.decided_on)) return { allowed: false, reason: 'owner_allowed is true but decided_by or decided_on is empty' };
  if (!isDate(entry.decided_on)) return { allowed: false, reason: 'decided_on is not a calendar date written YYYY-MM-DD' };
  return { allowed: true, reason: `the owner allowed auto-posting (${entry.decided_by.trim()}, ${entry.decided_on.trim()})` };
}

function requireAutoPostAllowed(repoRoot) {
  const result = autoPostAllowed(repoRoot);
  if (!result.allowed) throw new AutoPostRefused(result.reason);
  return result;
}

module.exports = { autoPostAllowed, requireAutoPostAllowed, AutoPostRefused };
