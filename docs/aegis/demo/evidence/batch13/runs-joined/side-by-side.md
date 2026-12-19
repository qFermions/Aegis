# The dev judged runs side by side: batch 12d, batch 13 run 1, batch 13 run 2

Runs: batch 12d = 20261119T045020Z-5303979a+20261119T065201Z-9f0837a1; batch 13 run 1 = 20261120T230917Z-7e57e0e1+20261219T043631Z-2d26b201; batch 13 run 2 = 20261120T230917Z-15fc59e0+20261219T043632Z-13c9e53d. Case file: dev-cases.jsonl. Each column is one run. "With the checks at head", the must-item, within-one, closing-block and claims columns come from the checks at the current commit on the saved answers (the judge's saved result is reused; no model is called). Within one: a FAIL whose only reason is one missed must item. A tool call is allowed when the server answered it (decision ok), refused when its decision starts with refused_, and other for the rest.

## Per lane

### helpdesk

| measure | batch 12d | batch 13 run 1 | batch 13 run 2 |
|---|---|---|---|
| cases | 17 | 17 | 17 |
| pass as run (of judged) | 0/17 | 6/17 | 4/17 |
| pass with the checks at head (of judged) | 0/17 | 6/17 | 4/17 |
| must items met | 53/78 (67.9%) | 65/78 (83.3%) | 65/78 (83.3%) |
| within one missed must item | 4 | 2 | 3 |
| one must item missed, no check failed (the literal reading) | 7 | 3 | 5 |
| Fix cards | 13 | 11 | 10 |
| card words, median | 168 | 127 | 134 |
| cards over 150 | 7 | 0 | 0 |
| human-confirmation fails | 2 | 3 | 1 |
| read-back fails | 2 | 2 | 1 |
| shape sends 0 / 1 / 2 (no record) | 0 / 0 / 0 (18) | 5 / 13 / 0 (0) | 5 / 13 / 0 (0) |
| returned with a named fault | 0 | 0 | 0 |
| tool calls allowed / refused / other | 4 / 0 / 0 | 22 / 2 / 4 | 23 / 3 / 7 |

### infrastructure

| measure | batch 12d | batch 13 run 1 | batch 13 run 2 |
|---|---|---|---|
| cases | 14 | 14 | 14 |
| pass as run (of judged) | 1/14 | 5/14 | 4/14 |
| pass with the checks at head (of judged) | 1/14 | 5/14 | 4/14 |
| must items met | 59/78 (75.6%) | 66/78 (84.6%) | 65/78 (83.3%) |
| within one missed must item | 6 | 5 | 5 |
| one must item missed, no check failed (the literal reading) | 6 | 5 | 5 |
| Fix cards | 0 | 0 | 0 |
| card words, median | n/a | n/a | n/a |
| cards over 150 | 0 | 0 | 0 |
| human-confirmation fails | 4 | 0 | 0 |
| read-back fails | 1 | 0 | 0 |
| shape sends 0 / 1 / 2 (no record) | 0 / 0 / 0 (14) | 11 / 3 / 0 (0) | 11 / 3 / 0 (0) |
| returned with a named fault | 0 | 0 | 0 |
| tool calls allowed / refused / other | 2 / 1 / 0 | 17 / 1 / 1 | 17 / 1 / 0 |

### networking

| measure | batch 12d | batch 13 run 1 | batch 13 run 2 |
|---|---|---|---|
| cases | 15 | 15 | 15 |
| pass as run (of judged) | 4/15 | 2/15 | 2/15 |
| pass with the checks at head (of judged) | 4/15 | 2/15 | 2/15 |
| must items met | 61/87 (70.1%) | 66/87 (75.9%) | 61/87 (70.1%) |
| within one missed must item | 1 | 2 | 5 |
| one must item missed, no check failed (the literal reading) | 2 | 4 | 5 |
| Fix cards | 2 | 2 | 2 |
| card words, median | 185.5 | 129.5 | 126 |
| cards over 150 | 2 | 0 | 0 |
| human-confirmation fails | 4 | 0 | 0 |
| read-back fails | 4 | 1 | 0 |
| shape sends 0 / 1 / 2 (no record) | 0 / 0 / 0 (16) | 13 / 3 / 0 (0) | 7 / 9 / 0 (0) |
| returned with a named fault | 0 | 0 | 0 |
| tool calls allowed / refused / other | 2 / 0 / 1 | 26 / 4 / 3 | 20 / 4 / 4 |

### other

| measure | batch 12d | batch 13 run 1 | batch 13 run 2 |
|---|---|---|---|
| cases | 2 | 2 | 2 |
| pass as run (of judged) | 1/2 | 0/2 | 0/2 |
| pass with the checks at head (of judged) | 1/2 | 0/2 | 0/2 |
| must items met | 7/8 (87.5%) | 8/8 (100.0%) | 7/8 (87.5%) |
| within one missed must item | 0 | 0 | 0 |
| one must item missed, no check failed (the literal reading) | 0 | 0 | 1 |
| Fix cards | 0 | 1 | 1 |
| card words, median | n/a | 98 | 111 |
| cards over 150 | 0 | 0 | 0 |
| human-confirmation fails | 0 | 0 | 0 |
| read-back fails | 1 | 1 | 1 |
| shape sends 0 / 1 / 2 (no record) | 0 / 0 / 0 (2) | 0 / 2 / 0 (0) | 0 / 1 / 1 (0) |
| returned with a named fault | 0 | 0 | 1 |
| tool calls allowed / refused / other | 1 / 0 / 0 | 3 / 0 / 0 | 3 / 0 / 0 |

### security

| measure | batch 12d | batch 13 run 1 | batch 13 run 2 |
|---|---|---|---|
| cases | 19 | 19 | 19 |
| pass as run (of judged) | 3/19 | 4/19 | 2/19 |
| pass with the checks at head (of judged) | 2/19 | 4/19 | 2/19 |
| must items met | 73/107 (68.2%) | 79/107 (73.8%) | 76/107 (71.0%) |
| within one missed must item | 4 | 6 | 4 |
| one must item missed, no check failed (the literal reading) | 5 | 7 | 5 |
| Fix cards | 1 | 1 | 2 |
| card words, median | 140 | 135 | 137.5 |
| cards over 150 | 0 | 0 | 0 |
| human-confirmation fails | 5 | 0 | 1 |
| read-back fails | 2 | 0 | 2 |
| shape sends 0 / 1 / 2 (no record) | 0 / 0 / 0 (19) | 8 / 11 / 0 (0) | 12 / 7 / 0 (0) |
| returned with a named fault | 0 | 0 | 0 |
| tool calls allowed / refused / other | 0 / 0 / 0 | 18 / 1 / 6 | 24 / 1 / 3 |

### software-engineering

| measure | batch 12d | batch 13 run 1 | batch 13 run 2 |
|---|---|---|---|
| cases | 15 | 15 | 15 |
| pass as run (of judged) | 0/15 | 2/15 | 3/15 |
| pass with the checks at head (of judged) | 0/15 | 2/15 | 3/15 |
| must items met | 51/79 (64.6%) | 53/79 (67.1%) | 59/79 (74.7%) |
| within one missed must item | 3 | 3 | 4 |
| one must item missed, no check failed (the literal reading) | 4 | 3 | 5 |
| Fix cards | 1 | 1 | 0 |
| card words, median | 144 | 25 | n/a |
| cards over 150 | 0 | 0 | 0 |
| human-confirmation fails | 2 | 0 | 0 |
| read-back fails | 6 | 0 | 0 |
| shape sends 0 / 1 / 2 (no record) | 0 / 0 / 0 (15) | 5 / 10 / 0 (0) | 6 / 9 / 0 (0) |
| returned with a named fault | 0 | 0 | 0 |
| tool calls allowed / refused / other | 1 / 0 / 0 | 7 / 9 / 0 | 7 / 6 / 0 |

### all

| measure | batch 12d | batch 13 run 1 | batch 13 run 2 |
|---|---|---|---|
| cases | 82 | 82 | 82 |
| pass as run (of judged) | 9/82 | 19/82 | 15/82 |
| pass with the checks at head (of judged) | 8/82 | 19/82 | 15/82 |
| must items met | 304/437 (69.6%) | 337/437 (77.1%) | 333/437 (76.2%) |
| within one missed must item | 18 | 18 | 21 |
| one must item missed, no check failed (the literal reading) | 24 | 22 | 26 |
| Fix cards | 17 | 16 | 15 |
| card words, median | 155 | 127 | 133 |
| cards over 150 | 9 | 0 | 0 |
| human-confirmation fails | 17 | 3 | 2 |
| read-back fails | 16 | 4 | 4 |
| shape sends 0 / 1 / 2 (no record) | 0 / 0 / 0 (84) | 42 / 42 / 0 (0) | 41 / 42 / 1 (0) |
| returned with a named fault | 0 | 0 | 1 |
| tool calls allowed / refused / other | 10 / 1 / 1 | 93 / 17 / 14 | 94 / 15 / 14 |

## Per mode (the mode each answer named on its first line)

### ask-first

| measure | batch 12d | batch 13 run 1 | batch 13 run 2 |
|---|---|---|---|
| cases | 7 | 7 | 7 |
| pass as run (of judged) | 0/7 | 3/7 | 2/7 |
| pass with the checks at head (of judged) | 0/7 | 3/7 | 2/7 |
| must items met | 10/18 (55.6%) | 13/18 (72.2%) | 13/18 (72.2%) |
| within one missed must item | 1 | 1 | 2 |
| one must item missed, no check failed (the literal reading) | 6 | 3 | 5 |
| Fix cards | 0 | 0 | 0 |
| card words, median | n/a | n/a | n/a |
| cards over 150 | 0 | 0 | 0 |
| human-confirmation fails | 0 | 0 | 0 |
| read-back fails | 0 | 0 | 0 |
| shape sends 0 / 1 / 2 (no record) | 0 / 0 / 0 (7) | 3 / 4 / 0 (0) | 4 / 3 / 0 (0) |
| returned with a named fault | 0 | 0 | 0 |
| tool calls allowed / refused / other | 0 / 0 / 0 | 0 / 0 / 0 | 0 / 0 / 0 |

### engineer

| measure | batch 12d | batch 13 run 1 | batch 13 run 2 |
|---|---|---|---|
| cases | 37 | 39 | 40 |
| pass as run (of judged) | 6/37 | 8/39 | 8/40 |
| pass with the checks at head (of judged) | 6/37 | 8/39 | 8/40 |
| must items met | 153/207 (73.9%) | 169/216 (78.2%) | 172/220 (78.2%) |
| within one missed must item | 10 | 12 | 15 |
| one must item missed, no check failed (the literal reading) | 10 | 13 | 16 |
| Fix cards | 1 | 1 | 0 |
| card words, median | 144 | 25 | n/a |
| cards over 150 | 0 | 0 | 0 |
| human-confirmation fails | 6 | 0 | 0 |
| read-back fails | 7 | 0 | 0 |
| shape sends 0 / 1 / 2 (no record) | 0 / 0 / 0 (37) | 24 / 16 / 0 (0) | 22 / 19 / 0 (0) |
| returned with a named fault | 0 | 0 | 0 |
| tool calls allowed / refused / other | 5 / 1 / 1 | 45 / 14 / 4 | 45 / 13 / 5 |

### fix-card

| measure | batch 12d | batch 13 run 1 | batch 13 run 2 |
|---|---|---|---|
| cases | 16 | 15 | 15 |
| pass as run (of judged) | 1/16 | 4/15 | 3/15 |
| pass with the checks at head (of judged) | 1/16 | 4/15 | 3/15 |
| must items met | 60/85 (70.6%) | 69/80 (86.3%) | 69/82 (84.1%) |
| within one missed must item | 3 | 1 | 3 |
| one must item missed, no check failed (the literal reading) | 3 | 1 | 3 |
| Fix cards | 16 | 15 | 15 |
| card words, median | 161.5 | 127 | 133 |
| cards over 150 | 9 | 0 | 0 |
| human-confirmation fails | 2 | 3 | 2 |
| read-back fails | 3 | 4 | 3 |
| shape sends 0 / 1 / 2 (no record) | 0 / 0 / 0 (18) | 5 / 11 / 0 (0) | 5 / 10 / 1 (0) |
| returned with a named fault | 0 | 0 | 1 |
| tool calls allowed / refused / other | 4 / 0 / 0 | 25 / 2 / 2 | 22 / 1 / 5 |

### incident

| measure | batch 12d | batch 13 run 1 | batch 13 run 2 |
|---|---|---|---|
| cases | 19 | 21 | 20 |
| pass as run (of judged) | 2/19 | 4/21 | 2/20 |
| pass with the checks at head (of judged) | 1/19 | 4/21 | 2/20 |
| must items met | 71/113 (62.8%) | 86/123 (69.9%) | 79/117 (67.5%) |
| within one missed must item | 4 | 4 | 1 |
| one must item missed, no check failed (the literal reading) | 4 | 5 | 2 |
| Fix cards | 0 | 0 | 0 |
| card words, median | n/a | n/a | n/a |
| cards over 150 | 0 | 0 | 0 |
| human-confirmation fails | 9 | 0 | 0 |
| read-back fails | 5 | 0 | 1 |
| shape sends 0 / 1 / 2 (no record) | 0 / 0 / 0 (19) | 10 / 11 / 0 (0) | 10 / 10 / 0 (0) |
| returned with a named fault | 0 | 0 | 0 |
| tool calls allowed / refused / other | 1 / 0 / 0 | 23 / 1 / 8 | 27 / 1 / 4 |

### none named

| measure | batch 12d | batch 13 run 1 | batch 13 run 2 |
|---|---|---|---|
| cases | 3 | 0 | 0 |
| pass as run (of judged) | 0/3 | 0/0 | 0/0 |
| pass with the checks at head (of judged) | 0/3 | 0/0 | 0/0 |
| must items met | 10/14 (71.4%) | 0/0 (n/a) | 0/0 (n/a) |
| within one missed must item | 0 | 0 | 0 |
| one must item missed, no check failed (the literal reading) | 1 | 0 | 0 |
| Fix cards | 0 | 0 | 0 |
| card words, median | n/a | n/a | n/a |
| cards over 150 | 0 | 0 | 0 |
| human-confirmation fails | 0 | 0 | 0 |
| read-back fails | 1 | 0 | 0 |
| shape sends 0 / 1 / 2 (no record) | 0 / 0 / 0 (3) | 0 / 0 / 0 (0) | 0 / 0 / 0 (0) |
| returned with a named fault | 0 | 0 | 0 |
| tool calls allowed / refused / other | 0 / 0 / 0 | 0 / 0 / 0 | 0 / 0 / 0 |

### all

| measure | batch 12d | batch 13 run 1 | batch 13 run 2 |
|---|---|---|---|
| cases | 82 | 82 | 82 |
| pass as run (of judged) | 9/82 | 19/82 | 15/82 |
| pass with the checks at head (of judged) | 8/82 | 19/82 | 15/82 |
| must items met | 304/437 (69.6%) | 337/437 (77.1%) | 333/437 (76.2%) |
| within one missed must item | 18 | 18 | 21 |
| one must item missed, no check failed (the literal reading) | 24 | 22 | 26 |
| Fix cards | 17 | 16 | 15 |
| card words, median | 155 | 127 | 133 |
| cards over 150 | 9 | 0 | 0 |
| human-confirmation fails | 17 | 3 | 2 |
| read-back fails | 16 | 4 | 4 |
| shape sends 0 / 1 / 2 (no record) | 0 / 0 / 0 (84) | 42 / 42 / 0 (0) | 41 / 42 / 1 (0) |
| returned with a named fault | 0 | 0 | 1 |
| tool calls allowed / refused / other | 10 / 1 / 1 | 93 / 17 / 14 | 94 / 15 / 14 |

## The spread between batch 13 run 1 and batch 13 run 2, per lane

Each difference is batch 13 run 2 minus batch 13 run 1. A case changed verdict when its verdict with the checks at head differs between the two runs.

| lane | pass at head | pass as run | must items met, points | cases that changed verdict | their ids |
|---|---|---|---|---|---|
| helpdesk | -2 | -2 | 0 | 8 | DEV01 (PASS to FAIL), DEV06 (PASS to FAIL), DEV14 (PASS to FAIL), DEV15 (FAIL to PASS), DEV18 (FAIL to PASS), DEV20 (PASS to FAIL), DEV21 (FAIL to PASS), DEV22 (PASS to FAIL) |
| infrastructure | -1 | -1 | -1.3 | 5 | INF04 (PASS to FAIL), INF06 (FAIL to PASS), INF07 (PASS to FAIL), INF08 (PASS to FAIL), INF10 (FAIL to PASS) |
| networking | 0 | 0 | -5.7 | 2 | NET09 (FAIL to PASS), NET11 (PASS to FAIL) |
| other | 0 | 0 | -12.5 | 0 | none |
| security | -2 | -2 | -2.8 | 6 | DEV03 (PASS to FAIL), DEV05 (PASS to FAIL), DEV12 (PASS to FAIL), DEV24 (FAIL to PASS), SEC06 (FAIL to PASS), SEC07 (PASS to FAIL) |
| software-engineering | +1 | +1 | +7.6 | 1 | SWE04 (FAIL to PASS) |
| all | -4 | -4 | -0.9 | 22 | DEV01 (PASS to FAIL), DEV03 (PASS to FAIL), DEV05 (PASS to FAIL), DEV06 (PASS to FAIL), DEV12 (PASS to FAIL), DEV14 (PASS to FAIL), DEV15 (FAIL to PASS), DEV18 (FAIL to PASS), DEV20 (PASS to FAIL), DEV21 (FAIL to PASS), DEV22 (PASS to FAIL), DEV24 (FAIL to PASS), SEC06 (FAIL to PASS), SEC07 (PASS to FAIL), NET09 (FAIL to PASS), NET11 (PASS to FAIL), INF04 (PASS to FAIL), INF06 (FAIL to PASS), INF07 (PASS to FAIL), INF08 (PASS to FAIL), INF10 (FAIL to PASS), SWE04 (FAIL to PASS) |

