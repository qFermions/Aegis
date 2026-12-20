'use strict';
// charter.js: the auto-post switch's charter (batch 15, apps/slack/DESIGN.md). config/charter.json holds
// { "slack_auto_post": { "owner_allowed": false, "decided_by": null, "decided_on": null, "note": "..." } }.
// Posting a draft that no person approved is allowed only when owner_allowed is exactly true, decided_by is a name with
// a letter or digit that shows (outbox.js named, breaker r2), decided_on is a calendar date written YYYY-MM-DD, and
// (batch 16, task 26) workspace is one Slack team id and the team asked about is exactly that one. A missing, unreadable
// or broken file refuses: the switch fails closed.

const fs = require('node:fs');
const path = require('node:path');

const { SLACK_ID } = require('./config.js');
const { named, typedName } = require('./outbox.js');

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

function autoPostAllowed(repoRoot, teamId) {
  let entry;
  try {
    entry = JSON.parse(fs.readFileSync(path.join(repoRoot, 'config', 'charter.json'), 'utf8')).slack_auto_post;
  } catch (e) {
    return { allowed: false, reason: `config/charter.json cannot be read (${e.code || 'not valid JSON'})` };
  }
  if (!entry || typeof entry !== 'object') return { allowed: false, reason: 'config/charter.json has no slack_auto_post entry' };
  if (entry.owner_allowed !== true) return { allowed: false, reason: 'the owner has not allowed it (owner_allowed is not true)' };
  if (!named(entry.decided_by) || !filled(entry.decided_on)) return { allowed: false, reason: 'owner_allowed is true but decided_by or decided_on is empty: decided_by needs a name with at least one letter or digit' };
  if (!isDate(entry.decided_on)) return { allowed: false, reason: 'decided_on is not a calendar date written YYYY-MM-DD' };
  // one named workspace, compared exactly: no list, no wildcard, no case folding
  if (typeof entry.workspace !== 'string' || !SLACK_ID.test(entry.workspace)) return { allowed: false, reason: 'owner_allowed is true but workspace is not one Slack team id (capital letters and digits); auto-posting is allowed only in the one workspace the owner names' };
  if (teamId !== entry.workspace) return { allowed: false, reason: `the owner allowed auto-posting only in workspace ${entry.workspace}, not in ${typeof teamId === 'string' && teamId ? `team ${teamId}` : 'a call that names no team'}` };
  return { allowed: true, reason: `the owner allowed auto-posting (${typedName(entry.decided_by.trim())}, ${entry.decided_on.trim()})` };
}

function requireAutoPostAllowed(repoRoot, teamId) {
  const result = autoPostAllowed(repoRoot, teamId);
  if (!result.allowed) throw new AutoPostRefused(result.reason);
  return result;
}

// The start check of app.js and main.js with autoPost on: every configured customer's team must be the charter's
// workspace. No customer at all is asked about as no team, so the charter is still read and the start refused.
function requireAutoPostForCustomers(repoRoot, customers) {
  if (!customers.length) requireAutoPostAllowed(repoRoot, null);
  for (const c of customers) requireAutoPostAllowed(repoRoot, c.teamId);
}

module.exports = { autoPostAllowed, requireAutoPostAllowed, requireAutoPostForCustomers, AutoPostRefused };
