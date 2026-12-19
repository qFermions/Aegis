#!/usr/bin/env bash
# words-added.sh: batch 13, tasks 3 and 4. Words (wc -w) in each rule, knowledge and runbook file this batch's lane
# builder changed, at the start commit 251acd98 and at HEAD, and the growth of docs/aegis/answer-format.md per commit.
# Prints a markdown table; run from any folder of the working copy.
cd "$(git rev-parse --show-toplevel)" || exit 2
echo "Words per file (wc -w) at 251acd98 and at $(git rev-parse --short HEAD), made by docs/aegis/demo/evidence/batch13/tools/words-added.sh."
echo
echo "| file | words at 251acd98 | words now | net added |"
echo "|---|---|---|---|"
total=0
for f in $(git diff --name-only 251acd98 HEAD -- docs/aegis/answer-format.md knowledge .claude/commands); do
  a=$(git show "251acd98:$f" | wc -w | tr -d ' ')
  b=$(wc -w < "$f" | tr -d ' ')
  total=$((total + b - a))
  echo "| $f | $a | $b | $((b - a)) |"
done
echo "| all | | | $total |"
echo
echo "answer-format.md, per commit:"
echo
for c in $(git log --reverse --format=%h 251acd98..HEAD -- docs/aegis/answer-format.md); do
  p=$(git show "$c~1:docs/aegis/answer-format.md" | wc -w | tr -d ' ')
  n=$(git show "$c:docs/aegis/answer-format.md" | wc -w | tr -d ' ')
  echo "- $c $(git log -1 --format=%s "$c" | cut -c1-90): $p to $n ($((n - p)))"
done
