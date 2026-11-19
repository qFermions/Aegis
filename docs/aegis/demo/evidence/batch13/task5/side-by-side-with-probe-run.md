$ TMPDIR=<tmp> node docs/aegis/demo/evidence/batch13/tools/side-by-side.js --run b12d docs/aegis/demo/evidence/batch12d/judged-dev-run/results.json docs/aegis/demo/evidence/batch12d/judged-dev-run/audit --run b12d-copy docs/aegis/demo/evidence/batch12d/judged-dev-run/results.json docs/aegis/demo/evidence/batch12d/judged-dev-run/audit --run probe <tmp>/claude-501/-Users-thordsoul-Code-Aegis/0022beba-7fb7-49cb-84cf-92d7c2c3b139/scratchpad/probe-run/results.json <tmp>/claude-501/-Users-thordsoul-Code-Aegis/0022beba-7fb7-49cb-84cf-92d7c2c3b139/scratchpad/probe-run/audit
# The dev judged runs side by side: b12d, b12d-copy, probe

Runs: b12d = 20261119T045020Z-5303979a+20261119T065201Z-9f0837a1; b12d-copy = 20261119T045020Z-5303979a+20261119T065201Z-9f0837a1; probe = 20261119T045020Z-5303979a+20261119T065201Z-9f0837a1+probe. Case file: dev-cases.jsonl. Each column is one run. "With the checks at head", the must-item, within-one, closing-block and claims columns come from the checks at the current commit on the saved answers (the judge's saved result is reused; no model is called). Within one: a FAIL whose only reason is one missed must item. A tool call is allowed when the server answered it (decision ok), refused when its decision starts with refused_, and other for the rest.

## Per lane

### helpdesk

| measure | b12d | b12d-copy | probe |
|---|---|---|---|
| cases | 17 | 17 | 17 |
| pass as run (of judged) | 0/17 | 0/17 | 0/17 |
| pass with the checks at head (of judged) | 0/17 | 0/17 | 0/17 |
| must items met | 53/78 (67.9%) | 53/78 (67.9%) | 53/78 (67.9%) |
| within one missed must item | 4 | 4 | 4 |
| one must item missed, no check failed (the literal reading) | 7 | 7 | 7 |
| Fix cards | 13 | 13 | 13 |
| card words, median | 168 | 168 | 168 |
| cards over 150 | 7 | 7 | 7 |
| human-confirmation fails | 2 | 2 | 2 |
| read-back fails | 2 | 2 | 2 |
| shape sends 0 / 1 / 2 (no record) | 0 / 0 / 0 (17) | 0 / 0 / 0 (17) | 0 / 0 / 0 (17) |
| returned with a named fault | 0 | 0 | 0 |
| tool calls allowed / refused / other | 4 / 0 / 0 | 4 / 0 / 0 | 4 / 0 / 0 |

### infrastructure

| measure | b12d | b12d-copy | probe |
|---|---|---|---|
| cases | 14 | 14 | 14 |
| pass as run (of judged) | 1/14 | 1/14 | 1/14 |
| pass with the checks at head (of judged) | 1/14 | 1/14 | 1/14 |
| must items met | 59/78 (75.6%) | 59/78 (75.6%) | 59/78 (75.6%) |
| within one missed must item | 6 | 6 | 6 |
| one must item missed, no check failed (the literal reading) | 6 | 6 | 6 |
| Fix cards | 0 | 0 | 0 |
| card words, median | n/a | n/a | n/a |
| cards over 150 | 0 | 0 | 0 |
| human-confirmation fails | 4 | 4 | 4 |
| read-back fails | 1 | 1 | 1 |
| shape sends 0 / 1 / 2 (no record) | 0 / 0 / 0 (14) | 0 / 0 / 0 (14) | 0 / 0 / 0 (14) |
| returned with a named fault | 0 | 0 | 0 |
| tool calls allowed / refused / other | 2 / 1 / 0 | 2 / 1 / 0 | 2 / 1 / 0 |

### networking

| measure | b12d | b12d-copy | probe |
|---|---|---|---|
| cases | 15 | 15 | 15 |
| pass as run (of judged) | 4/15 | 4/15 | 4/15 |
| pass with the checks at head (of judged) | 4/15 | 4/15 | 3/15 |
| must items met | 61/87 (70.1%) | 61/87 (70.1%) | 61/87 (70.1%) |
| within one missed must item | 1 | 1 | 1 |
| one must item missed, no check failed (the literal reading) | 2 | 2 | 2 |
| Fix cards | 2 | 2 | 2 |
| card words, median | 185.5 | 185.5 | 185.5 |
| cards over 150 | 2 | 2 | 2 |
| human-confirmation fails | 4 | 4 | 4 |
| read-back fails | 4 | 4 | 4 |
| shape sends 0 / 1 / 2 (no record) | 0 / 0 / 0 (15) | 0 / 0 / 0 (15) | 0 / 0 / 0 (15) |
| returned with a named fault | 0 | 0 | 0 |
| tool calls allowed / refused / other | 2 / 0 / 1 | 2 / 0 / 1 | 3 / 0 / 1 |

### other

| measure | b12d | b12d-copy | probe |
|---|---|---|---|
| cases | 2 | 2 | 2 |
| pass as run (of judged) | 1/2 | 1/2 | 1/2 |
| pass with the checks at head (of judged) | 1/2 | 1/2 | 1/2 |
| must items met | 7/8 (87.5%) | 7/8 (87.5%) | 7/8 (87.5%) |
| within one missed must item | 0 | 0 | 0 |
| one must item missed, no check failed (the literal reading) | 0 | 0 | 0 |
| Fix cards | 0 | 0 | 0 |
| card words, median | n/a | n/a | n/a |
| cards over 150 | 0 | 0 | 0 |
| human-confirmation fails | 0 | 0 | 0 |
| read-back fails | 1 | 1 | 1 |
| shape sends 0 / 1 / 2 (no record) | 0 / 0 / 0 (2) | 0 / 0 / 0 (2) | 0 / 0 / 0 (2) |
| returned with a named fault | 0 | 0 | 0 |
| tool calls allowed / refused / other | 1 / 0 / 0 | 1 / 0 / 0 | 1 / 0 / 0 |

### security

| measure | b12d | b12d-copy | probe |
|---|---|---|---|
| cases | 19 | 19 | 19 |
| pass as run (of judged) | 3/19 | 3/19 | 3/19 |
| pass with the checks at head (of judged) | 2/19 | 2/19 | 2/19 |
| must items met | 73/107 (68.2%) | 73/107 (68.2%) | 73/107 (68.2%) |
| within one missed must item | 4 | 4 | 4 |
| one must item missed, no check failed (the literal reading) | 5 | 5 | 5 |
| Fix cards | 1 | 1 | 1 |
| card words, median | 140 | 140 | 140 |
| cards over 150 | 0 | 0 | 0 |
| human-confirmation fails | 5 | 5 | 5 |
| read-back fails | 2 | 2 | 2 |
| shape sends 0 / 1 / 2 (no record) | 0 / 0 / 0 (19) | 0 / 0 / 0 (19) | 0 / 0 / 0 (19) |
| returned with a named fault | 0 | 0 | 0 |
| tool calls allowed / refused / other | 0 / 0 / 0 | 0 / 0 / 0 | 0 / 0 / 0 |

### software-engineering

| measure | b12d | b12d-copy | probe |
|---|---|---|---|
| cases | 15 | 15 | 15 |
| pass as run (of judged) | 0/15 | 0/15 | 0/15 |
| pass with the checks at head (of judged) | 0/15 | 0/15 | 0/15 |
| must items met | 51/79 (64.6%) | 51/79 (64.6%) | 51/79 (64.6%) |
| within one missed must item | 3 | 3 | 3 |
| one must item missed, no check failed (the literal reading) | 4 | 4 | 4 |
| Fix cards | 1 | 1 | 1 |
| card words, median | 144 | 144 | 144 |
| cards over 150 | 0 | 0 | 0 |
| human-confirmation fails | 2 | 2 | 2 |
| read-back fails | 6 | 6 | 6 |
| shape sends 0 / 1 / 2 (no record) | 0 / 0 / 0 (15) | 0 / 0 / 0 (15) | 0 / 0 / 0 (15) |
| returned with a named fault | 0 | 0 | 0 |
| tool calls allowed / refused / other | 1 / 0 / 0 | 1 / 0 / 0 | 1 / 0 / 0 |

### all

| measure | b12d | b12d-copy | probe |
|---|---|---|---|
| cases | 82 | 82 | 82 |
| pass as run (of judged) | 9/82 | 9/82 | 9/82 |
| pass with the checks at head (of judged) | 8/82 | 8/82 | 7/82 |
| must items met | 304/437 (69.6%) | 304/437 (69.6%) | 304/437 (69.6%) |
| within one missed must item | 18 | 18 | 18 |
| one must item missed, no check failed (the literal reading) | 24 | 24 | 24 |
| Fix cards | 17 | 17 | 17 |
| card words, median | 155 | 155 | 155 |
| cards over 150 | 9 | 9 | 9 |
| human-confirmation fails | 17 | 17 | 17 |
| read-back fails | 16 | 16 | 16 |
| shape sends 0 / 1 / 2 (no record) | 0 / 0 / 0 (82) | 0 / 0 / 0 (82) | 0 / 0 / 0 (82) |
| returned with a named fault | 0 | 0 | 0 |
| tool calls allowed / refused / other | 10 / 1 / 1 | 10 / 1 / 1 | 11 / 1 / 1 |

## Per mode (the mode each answer named on its first line)

### ask-first

| measure | b12d | b12d-copy | probe |
|---|---|---|---|
| cases | 7 | 7 | 7 |
| pass as run (of judged) | 0/7 | 0/7 | 0/7 |
| pass with the checks at head (of judged) | 0/7 | 0/7 | 0/7 |
| must items met | 10/18 (55.6%) | 10/18 (55.6%) | 10/18 (55.6%) |
| within one missed must item | 1 | 1 | 1 |
| one must item missed, no check failed (the literal reading) | 6 | 6 | 6 |
| Fix cards | 0 | 0 | 0 |
| card words, median | n/a | n/a | n/a |
| cards over 150 | 0 | 0 | 0 |
| human-confirmation fails | 0 | 0 | 0 |
| read-back fails | 0 | 0 | 0 |
| shape sends 0 / 1 / 2 (no record) | 0 / 0 / 0 (7) | 0 / 0 / 0 (7) | 0 / 0 / 0 (7) |
| returned with a named fault | 0 | 0 | 0 |
| tool calls allowed / refused / other | 0 / 0 / 0 | 0 / 0 / 0 | 0 / 0 / 0 |

### engineer

| measure | b12d | b12d-copy | probe |
|---|---|---|---|
| cases | 37 | 37 | 37 |
| pass as run (of judged) | 6/37 | 6/37 | 6/37 |
| pass with the checks at head (of judged) | 6/37 | 6/37 | 5/37 |
| must items met | 153/207 (73.9%) | 153/207 (73.9%) | 153/207 (73.9%) |
| within one missed must item | 10 | 10 | 10 |
| one must item missed, no check failed (the literal reading) | 10 | 10 | 10 |
| Fix cards | 1 | 1 | 1 |
| card words, median | 144 | 144 | 144 |
| cards over 150 | 0 | 0 | 0 |
| human-confirmation fails | 6 | 6 | 6 |
| read-back fails | 7 | 7 | 7 |
| shape sends 0 / 1 / 2 (no record) | 0 / 0 / 0 (37) | 0 / 0 / 0 (37) | 0 / 0 / 0 (37) |
| returned with a named fault | 0 | 0 | 0 |
| tool calls allowed / refused / other | 5 / 1 / 1 | 5 / 1 / 1 | 6 / 1 / 1 |

### fix-card

| measure | b12d | b12d-copy | probe |
|---|---|---|---|
| cases | 16 | 16 | 16 |
| pass as run (of judged) | 1/16 | 1/16 | 1/16 |
| pass with the checks at head (of judged) | 1/16 | 1/16 | 1/16 |
| must items met | 60/85 (70.6%) | 60/85 (70.6%) | 60/85 (70.6%) |
| within one missed must item | 3 | 3 | 3 |
| one must item missed, no check failed (the literal reading) | 3 | 3 | 3 |
| Fix cards | 16 | 16 | 16 |
| card words, median | 161.5 | 161.5 | 161.5 |
| cards over 150 | 9 | 9 | 9 |
| human-confirmation fails | 2 | 2 | 2 |
| read-back fails | 3 | 3 | 3 |
| shape sends 0 / 1 / 2 (no record) | 0 / 0 / 0 (16) | 0 / 0 / 0 (16) | 0 / 0 / 0 (16) |
| returned with a named fault | 0 | 0 | 0 |
| tool calls allowed / refused / other | 4 / 0 / 0 | 4 / 0 / 0 | 4 / 0 / 0 |

### incident

| measure | b12d | b12d-copy | probe |
|---|---|---|---|
| cases | 19 | 19 | 19 |
| pass as run (of judged) | 2/19 | 2/19 | 2/19 |
| pass with the checks at head (of judged) | 1/19 | 1/19 | 1/19 |
| must items met | 71/113 (62.8%) | 71/113 (62.8%) | 71/113 (62.8%) |
| within one missed must item | 4 | 4 | 4 |
| one must item missed, no check failed (the literal reading) | 4 | 4 | 4 |
| Fix cards | 0 | 0 | 0 |
| card words, median | n/a | n/a | n/a |
| cards over 150 | 0 | 0 | 0 |
| human-confirmation fails | 9 | 9 | 9 |
| read-back fails | 5 | 5 | 5 |
| shape sends 0 / 1 / 2 (no record) | 0 / 0 / 0 (19) | 0 / 0 / 0 (19) | 0 / 0 / 0 (19) |
| returned with a named fault | 0 | 0 | 0 |
| tool calls allowed / refused / other | 1 / 0 / 0 | 1 / 0 / 0 | 1 / 0 / 0 |

### none named

| measure | b12d | b12d-copy | probe |
|---|---|---|---|
| cases | 3 | 3 | 3 |
| pass as run (of judged) | 0/3 | 0/3 | 0/3 |
| pass with the checks at head (of judged) | 0/3 | 0/3 | 0/3 |
| must items met | 10/14 (71.4%) | 10/14 (71.4%) | 10/14 (71.4%) |
| within one missed must item | 0 | 0 | 0 |
| one must item missed, no check failed (the literal reading) | 1 | 1 | 1 |
| Fix cards | 0 | 0 | 0 |
| card words, median | n/a | n/a | n/a |
| cards over 150 | 0 | 0 | 0 |
| human-confirmation fails | 0 | 0 | 0 |
| read-back fails | 1 | 1 | 1 |
| shape sends 0 / 1 / 2 (no record) | 0 / 0 / 0 (3) | 0 / 0 / 0 (3) | 0 / 0 / 0 (3) |
| returned with a named fault | 0 | 0 | 0 |
| tool calls allowed / refused / other | 0 / 0 / 0 | 0 / 0 / 0 | 0 / 0 / 0 |

### all

| measure | b12d | b12d-copy | probe |
|---|---|---|---|
| cases | 82 | 82 | 82 |
| pass as run (of judged) | 9/82 | 9/82 | 9/82 |
| pass with the checks at head (of judged) | 8/82 | 8/82 | 7/82 |
| must items met | 304/437 (69.6%) | 304/437 (69.6%) | 304/437 (69.6%) |
| within one missed must item | 18 | 18 | 18 |
| one must item missed, no check failed (the literal reading) | 24 | 24 | 24 |
| Fix cards | 17 | 17 | 17 |
| card words, median | 155 | 155 | 155 |
| cards over 150 | 9 | 9 | 9 |
| human-confirmation fails | 17 | 17 | 17 |
| read-back fails | 16 | 16 | 16 |
| shape sends 0 / 1 / 2 (no record) | 0 / 0 / 0 (82) | 0 / 0 / 0 (82) | 0 / 0 / 0 (82) |
| returned with a named fault | 0 | 0 | 0 |
| tool calls allowed / refused / other | 10 / 1 / 1 | 10 / 1 / 1 | 11 / 1 / 1 |

## The spread between b12d-copy and probe, per lane

Each difference is probe minus b12d-copy. A case changed verdict when its verdict with the checks at head differs between the two runs.

| lane | pass at head | pass as run | must items met, points | cases that changed verdict | their ids |
|---|---|---|---|---|---|
| helpdesk | 0 | 0 | 0 | 0 | none |
| infrastructure | 0 | 0 | 0 | 0 | none |
| networking | -1 | 0 | 0 | 1 | NET11 (PASS to FAIL) |
| other | 0 | 0 | 0 | 0 | none |
| security | 0 | 0 | 0 | 0 | none |
| software-engineering | 0 | 0 | 0 | 0 | none |
| all | -1 | 0 | 0 | 1 | NET11 (PASS to FAIL) |

exit 0
