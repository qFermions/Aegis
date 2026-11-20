red: the README-only test added after the first green run, router not yet fixed: TMPDIR=<tmp> node --test scripts/eval/retrieval/lane-router.test.js
✔ the candidate has the shared interface (0.726208ms)
✔ routes to networking and a fitting file: Browsers show a certificate warning on our publi... (32.035292ms)
✔ routes to networking and a fitting file: Staff at [@Aegion_SITE_2] cannot resolve interna... (0.216792ms)
✔ routes to security and a fitting file: A developer pasted an AWS access key into a publ... (0.154459ms)
✔ routes to security and a fitting file: Finance got an email from a lookalike vendor dom... (0.198583ms)
✔ routes to software-engineering and a fitting file: Our GitHub Actions workflow is red since Monday:... (0.179ms)
✔ routes to software-engineering and a fitting file: The nightly Python script crashes with a traceba... (0.159667ms)
✔ routes to infrastructure and a fitting file: A pod in the payments namespace keeps restarting... (0.116833ms)
✔ routes to infrastructure and a fitting file: terraform plan wants to destroy and recreate the... (0.126417ms)
✔ routes to helpdesk and a fitting file: [FIRST_NAME] needs access to the shared mailbox ... (0.149833ms)
✔ routes to helpdesk and a fitting file: The printer on the second floor shows offline fo... (0.107833ms)
✔ a lane names its index file; helpdesk names none (0.239625ms)
✖ a ticket only a lane README matches names the lane index and no empty file list (0.31475ms)
✔ every path it names exists and sits under .claude/commands/ or knowledge/ (1.045292ms)
✔ the evidence counts as much as the ticket (0.11ms)
✔ the company setup does not move the route (0.097667ms)
✔ the same ticket gives the same answer, also after a fresh load (11.079292ms)
✔ it writes only its own words and the paths, never the ticket or an instruction in it (0.424666ms)
✔ an empty, filler-only or placeholder-only ticket returns an empty string (0.057333ms)
✔ a ticket that is only an injection line is routed by its plain words and names nothing outside the two roots (0.2115ms)
✔ the output stays under about 80 words (1.356459ms)
ℹ tests 21
ℹ suites 0
ℹ pass 20
ℹ fail 1
ℹ cancelled 0
ℹ skipped 0
ℹ todo 0
ℹ duration_ms 81.90325

✖ failing tests:

test at scripts/eval/retrieval/lane-router.test.js:79:1
✖ a ticket only a lane README matches names the lane index and no empty file list (0.31475ms)
  AssertionError [ERR_ASSERTION]: Lane router (from the runbook and lane text, not the ticket): lane infrastructure; lane index knowledge/infrastructure/README.md. Open first: . A starting point only: if these do not cover the ticket, search as usual.
      at TestContext.<anonymous> (<repo>/scripts/eval/retrieval/lane-router.test.js:83:10)
      at Test.runInAsyncScope (node:async_hooks:227:14)
      at Test.run (node:internal/test_runner/test:1402:25)
      at Test.processPendingSubtests (node:internal/test_runner/test:974:18)
      at Test.postRun (node:internal/test_runner/test:1542:19)
      at Test.run (node:internal/test_runner/test:1467:12)
      at async Test.processPendingSubtests (node:internal/test_runner/test:974:7) {
    generatedMessage: false,
    code: 'ERR_ASSERTION',
    actual: 'Lane router (from the runbook and lane text, not the ticket): lane infrastructure; lane index knowledge/infrastructure/README.md. Open first: . A starting point only: if these do not cover the ticket, search as usual.',
    expected: /Open first: \./,
    operator: 'doesNotMatch',
    diff: 'simple'
  }
exit 1
