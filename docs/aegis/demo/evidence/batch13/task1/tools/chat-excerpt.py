#!/usr/bin/env python3
# chat-excerpt.py <chat-pty out-dir>: batch 13, task 1. Prints what chat-pty.py saved: the shape check's states, then
# short windows of the screen text after each place the hook or the answer shows (the stop hook lines, the mode lines,
# the shape check line, the /cost total), with runs of white space folded. The screen's header is never printed.
import json
import re
import sys

out = sys.argv[1]
print('states:', json.dumps(json.load(open(f'{out}/states.json')), indent=1))
text = open(f'{out}/screen.txt').read()
seen = set()
for label, pattern in [('stop hook', r'Ran\s*1\s*stop\s*hook'), ('hook notice', r'stop hook problem|Stop hook feedback|Stop hook reported|Stop says:'), ('shape check line', r'Shape check:'), ('mode line', r'Mode:\s*(?:Ask first|Fix card|Engineer answer|Incident answer)'), ('cost', r'Estimated cost:\s*\$[0-9.]+')]:
    for m in list(re.finditer(pattern, text))[:6]:
        window = re.sub(r'\s+', ' ', text[m.start():m.start() + 260])
        key = window[:120]
        if key in seen:
            continue
        seen.add(key)
        print(f'[{label}] {window}')
