# patch_A.py <root> [fix|actoronly|foundonly|nolookahead]: breaker round 5 A, readOnly holds a clause with a result verb
import sys, os
root = sys.argv[1]
which = sys.argv[2] if len(sys.argv) > 2 else 'fix'
p = os.path.join(root, 'apps/slack/src/claims.js'); s = open(p, encoding='utf-8').read()
verbs = r"found|finds|confirmed|confirms|verified|verifies|see|sees|saw|seen|spotted|located|noticed"
ahead = r"(?!\s+(?:no|nothing|none)\b)"
if which == 'foundonly':  # wrong: "found" alone is a result
    verbs = "found"
if which == 'nolookahead':  # wrong: a result verb is held even when it found nothing ("found no other Mac")
    ahead = ""
result = "const RESULT = new RegExp(String.raw`\\b(?:" + verbs + ")\\b" + ahead + "`, 'i');\n"
if which == 'actoronly':  # wrong: a result verb held only after I or we
    result = "const RESULT = new RegExp(String.raw`\\b(?:I|we)\\s+(?:" + verbs + ")\\b" + ahead + "`, 'i');\n"
old_c = "// breaker round 4, K11: a clause that only says a read was made"
new_c = ("// breaker round 5, A: a read verb that says what the read found, confirmed or saw is no read only (\"I found your Mac in\n"
         "// Jamf\"), unless it found nothing (\"found no other Mac\")\n" + result + old_c)
old_n = "![PRODUCT_REPORT, STATE, SERIAL_VALUE, DEVICE_STATUS, IN_PRODUCT, ACCOUNT_CLAIM].some("
new_n = "![PRODUCT_REPORT, STATE, SERIAL_VALUE, DEVICE_STATUS, IN_PRODUCT, ACCOUNT_CLAIM, RESULT].some("
for old in (old_c, old_n):
    assert s.count(old) == 1, old[:50]
s = s.replace(old_c, new_c).replace(old_n, new_n)
open(p, 'w', encoding='utf-8').write(s)
print('ok', which)
