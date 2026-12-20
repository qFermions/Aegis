# patch_B.py <root> [fix|toend|wordonly|noor|noun]: breaker round 5 B, the "so" clause is freed only when every state is negated
import sys, os
root = sys.argv[1]
which = sys.argv[2] if len(sys.argv) > 2 else 'fix'
neg = r"(?:\b(?:no|not|never|nothing|none)\b|n't\b)"
fill = r"(?:(?:yet|been|be|being|ever|even|currently|fully|properly|really|actually|longer|still|is|are|was|were)\s+){0,2}"
state = r"[\w-]+"
coord = r"(?:,?\s+(?:or|nor)\s+[\w-]+)*"
un = r"|\b(?:un|non-?)(?:enrolled|managed|encrypted|supervised|compliant|registered|listed|known)\b"
body = neg + r"\s+" + fill + state + coord
if which == 'toend':  # wrong: takes out everything from the no-word on
    body = neg + r".*"
if which == 'wordonly':  # wrong: takes out only the no-word
    body = neg
if which == 'noor':  # wrong: a no-word covers one state only, not "or" after it
    body = neg + r"\s+" + fill + state
if which == 'noun':  # wrong: the un- and non- forms stay in
    un = ""
p = os.path.join(root, 'apps/slack/src/claims.js'); s = open(p, encoding='utf-8').read()
old_x = "module.exports = { lookupClaimProblems, ACCOUNT_STATE_CLAIM, softJoined, formsOf, SPLIT_REASON, readOnly };"
new_x = ("// breaker round 5, B: a clause states nothing found when no state is left once its negated states are taken out (\"not\n"
         "// enrolled yet\", \"isn't enrolled or managed\", \"unmanaged\"); \"enrolled, not retired\" still names \"enrolled\"\n"
         "const NEGATED_STATE = new RegExp(String.raw`" + body + un + "`, 'gi');\n"
         "const negatedOnly = (clause, entries) => !lookupClaimProblems(String(clause).replace(NEGATED_STATE, ' '), entries).length;\n\n"
         "module.exports = { lookupClaimProblems, ACCOUNT_STATE_CLAIM, softJoined, formsOf, SPLIT_REASON, readOnly, negatedOnly };")
assert s.count(old_x) == 1
s = s.replace(old_x, new_x)
open(p, 'w', encoding='utf-8').write(s)
p = os.path.join(root, 'apps/slack/src/contract.js'); s = open(p, encoding='utf-8').read()
edits = [
  ("const { lookupClaimProblems, ACCOUNT_STATE_CLAIM, softJoined, formsOf, SPLIT_REASON, readOnly } = require('./claims.js');",
   "const { lookupClaimProblems, ACCOUNT_STATE_CLAIM, softJoined, formsOf, SPLIT_REASON, readOnly, negatedOnly } = require('./claims.js');"),
  ("// breaker round 4, K11b: that \"so\" clause is freed only when it states no found state either (\"not managed yet\",\n"
   "// \"unmanaged\"); \"..., so it is enrolled\" states what the read found\n",
   "// breaker round 4, K11b: that \"so\" clause is freed only when it negates a state (\"not managed yet\", \"unmanaged\");\n"
   "// breaker round 5, B: and only when every state it names is negated (claims.js negatedOnly): \"enrolled, not retired\"\n"),
  ("NEGATED.test(c) && NOT_FOUND.test(all[i - 1]))", "NEGATED.test(c) && negatedOnly(c, entries) && NOT_FOUND.test(all[i - 1]))"),
]
for old, new in edits:
    assert s.count(old) == 1, old[:60]
    s = s.replace(old, new)
open(p, 'w', encoding='utf-8').write(s)
print('ok', which)
