'use strict';
// loopback-only.js: required first by the e2e and the demo, and by the Node children they start (--require). Every
// socket this Node process opens must go to this machine (127.0.0.1, ::1, localhost or a local socket file); a socket to
// any other host throws before a byte leaves, and the refusal is written to stderr. So no run of the e2e or the demo can
// reach a real Slack, Jamf, Fleet or directory. It guards this process only: the claude CLI the demo starts is not Node
// started here and talks to the model's API as it always does.

const net = require('node:net');

const LOOPBACK = new Set(['127.0.0.1', '::1', '[::1]', 'localhost', '::ffff:127.0.0.1']);
const refused = [];
const connect = net.Socket.prototype.connect;

// the host a connect call names: net.connect hands its options over in a normalized array, a direct call gives options
// or (port, host); a local socket file (options.path, or a string first) is this machine
function hostOf(args) {
  const first = Array.isArray(args[0]) ? args[0][0] : args[0];
  if (first && typeof first === 'object') return first.path ? 'localhost' : (first.host || 'localhost');
  if (typeof first === 'string' && !/^\d+$/.test(first)) return 'localhost';
  return typeof args[1] === 'string' ? args[1] : 'localhost';
}

net.Socket.prototype.connect = function loopbackOnly(...args) {
  const host = String(hostOf(args)).toLowerCase();
  if (!LOOPBACK.has(host)) {
    refused.push(host);
    process.stderr.write(`loopback-only: refused a socket to ${host}\n`);
    throw new Error(`loopback-only: a socket to ${host} was refused; this run may reach this machine only`);
  }
  return connect.apply(this, args);
};

module.exports = { refused };
