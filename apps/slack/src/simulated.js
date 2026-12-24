'use strict';
// The real app run against company folders (batch 16), for the thread runner (scripts/eval/thread/): one config of one
// customer per folder, draft only, events put in through src/fakes.js's InjectingReceiver as the e2e and the demo do.
// Nothing here reaches Slack: no token, no poster, autoPost false. The session is deps.session.runClaude, the real
// claude child unless the caller gives another.
//
//   const sim = startSimulated({ companyDirs: ['<absolute company folder>', ...], stateDir: '<absolute folder outside
//     the repository>', deps })   // deps: createApp's (session, now, logger, ...); lookupDeps are each company's own
//   const turn = await sim.send({ companyId, user, text, threadTs })   // threadTs: the first turn's, to continue it
//   // turn: { ts, threadTs, draft (the outbox record, or null when the app drafted nothing), lookups (the draft's
//   //         lookups log), timings (the draft's phase timings), mdmCalls (this turn's calls on the company's fake MDM) }

const fs = require('node:fs');
const path = require('node:path');

const { loadConfig } = require('./config.js');
const { createApp } = require('./app.js');
const { Outbox } = require('./outbox.js');
const { InjectingReceiver, messageBody, silentLogger } = require('./fakes.js');

function startSimulated({ companyDirs, stateDir, deps = {} }) {
  const file = path.join(stateDir, 'config.json');
  fs.writeFileSync(file, JSON.stringify({ stateDir, autoPost: false, customers: companyDirs.map((company) => ({ company })) }), { mode: 0o600 });
  const config = loadConfig(file);
  const receiver = new InjectingReceiver();
  createApp({ config, receiver, deps: {
    authorize: async () => ({ botId: 'B0SIMULATED', botUserId: 'U0SIMULATED' }),
    logger: silentLogger(),
    // no attachmentsRoot: the app makes its own in the system temp folder, as the live app does. Under the state folder,
    // which every session is denied whole, a session could not read its own asker's image (breaker r1 W4)
    ...deps,
  } });
  const outbox = new Outbox(config.stateDir);

  // Slack ts values, one per send and rising, from the wall clock in ms
  let last = 0;
  const nextTs = () => { last = Math.max(last + 1, Date.now()); return `${Math.floor(last / 1000)}.${String(last % 1000).padStart(3, '0')}000`; };

  async function send({ companyId, user, text, threadTs = null, files }) {
    const customer = config.customers.find((c) => c.id === companyId);
    if (!customer) throw new Error(`no company with id ${companyId}`);
    const ts = nextTs();
    const calls = customer.guidesOnly ? [] : customer.company.lookupDeps.transport.calls;
    const before = calls.length;
    await receiver.send(messageBody(customer.teamId, { channel: customer.helpChannels[0], user, text, ts, ...(threadTs ? { thread_ts: threadTs } : {}), ...(files ? { files } : {}) }));
    const draft = outbox.list().find((d) => d.customerId === customer.id && d.messageTs === ts) || null;
    return { ts, threadTs: threadTs || ts, draft, lookups: draft ? draft.lookups : [], timings: draft ? draft.timings || null : null, mdmCalls: calls.slice(before) };
  }

  return { config, receiver, outbox, send };
}

module.exports = { startSimulated };
