#!/usr/bin/env python3
# chat-pty.py <repo> <out-dir> <message> [<message> ...]: batch 13, task 1. Runs `node scripts/aegis-chat.js` under a
# pseudo-terminal with TMPDIR=/private/tmp, types each message after the last answer settled, then /cost and /exit. While
# the chat runs it reads the shape check's state file (the newest aegis-shape-*/state.json) once a second and keeps each
# distinct state. Writes <out-dir>/states.json and <out-dir>/screen.txt (the screen text with escape codes removed; the
# caller masks local paths before saving it as evidence). Prints a short summary.
import glob
import json
import os
import pty
import re
import select
import sys
import time

repo, out, messages = sys.argv[1], sys.argv[2], sys.argv[3:]
os.makedirs(out, exist_ok=True)
tmp = '/private/tmp'
before = set(glob.glob(os.path.join(tmp, 'aegis-shape-*')))
env = dict(os.environ, TMPDIR=tmp, COLUMNS='160', LINES='50')
pid, fd = pty.fork()
if pid == 0:
    os.chdir(repo)
    # CHAT_PTY_SCRIPT: another script to start instead of the chat (chat-notice-probe.js)
    os.execvpe('node', ['node', os.environ.get('CHAT_PTY_SCRIPT', 'scripts/aegis-chat.js')], env)

t0 = time.time()
screen = bytearray()
states = []
state_file = None
last = None
last_change = time.time()


def snap():
    global state_file, last, last_change
    if state_file is None:
        new = sorted((d for d in glob.glob(os.path.join(tmp, 'aegis-shape-*')) if d not in before), key=os.path.getmtime)
        if new:
            state_file = os.path.join(new[-1], 'state.json')
    if state_file and os.path.exists(state_file):
        try:
            text = open(state_file).read()
            s = json.loads(text)
        except Exception:
            return
        if text != last:
            last = text
            last_change = time.time()
            states.append({'seconds': round(time.time() - t0, 1), 'state': s})


def pump(seconds, until=None):
    end = time.time() + seconds
    while time.time() < end:
        r, _, _ = select.select([fd], [], [], 0.5)
        if r:
            try:
                data = os.read(fd, 65536)
            except OSError:
                return False
            if not data:
                return False
            screen.extend(data)
        snap()
        if until and until():
            return True
    return True


def plain():
    text = screen.decode('utf8', 'replace')
    text = re.sub(r'\x1b\[[0-9;?]*[ -/]*[@-~]', '', text)
    text = re.sub(r'\x1b\][^\x07]*\x07', '', text)
    return re.sub(r'\x1b[@-_]', '', text)


def typed(text):
    os.write(fd, text.encode())
    time.sleep(0.5)
    os.write(fd, b'\r')


pump(12)
if 'trust' in plain().lower():
    os.write(fd, b'\r')
    pump(8)
for i, message in enumerate(messages):
    seen = len(states)
    typed(message)
    # the answer has settled once a state for this message exists and nothing changed for 90 seconds (a send back makes
    # the session answer again, which takes well under that); at most ten minutes per message
    pump(600, until=lambda: len(states) > seen and time.time() - last_change > 90)
typed('/cost')
pump(10)
typed('/exit')
pump(30)
try:
    os.kill(pid, 15)
except ProcessLookupError:
    pass
json.dump(states, open(os.path.join(out, 'states.json'), 'w'), indent=2)
open(os.path.join(out, 'screen.txt'), 'w').write(plain())
left = os.path.exists(state_file) if state_file else None
print(json.dumps({'states': len(states), 'state_file_left_after_exit': left, 'seconds': round(time.time() - t0)}))
