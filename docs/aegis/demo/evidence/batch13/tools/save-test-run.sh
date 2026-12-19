#!/usr/bin/env bash
# save-test-run.sh <raw node --test output> <compare-failing output> <ladder --check output> <out file>: batch 13,
# tasks 3 and 4. Writes one evidence file with the commands, the comparison against the 41 baseline names, the ladder
# check and the full test output, with this machine's paths masked and each long dash written as a hyphen.
set -u
raw="$1"; compare="$2"; ladder="$3"; out="$4"
repo="$(git rev-parse --show-toplevel)"
main="$(dirname "$(git rev-parse --path-format=absolute --git-common-dir)")"
{
  echo "At $(git rev-parse --short HEAD) with every file of the next commit in place: TMPDIR=/private/tmp node --test scripts/demo/*.test.js scripts/eval/judged/*.test.js scripts/*.test.js scripts/lint/*.test.js (it exits 1 on the 41 PowerShell-only baseline names); node docs/aegis/demo/evidence/batch13/tools/compare-failing.js <that output> docs/aegis/demo/evidence/batch12/battery-final/failing-names.txt; node scripts/lint/ladder-audit.js --check. Paths masked."
  echo
  echo "--- compare-failing.js ---"; cat "$compare"
  echo; echo "--- ladder-audit --check ---"; cat "$ladder"
  echo; echo "--- the full node --test output ---"; cat "$raw"
} | sed -e "s#$repo#<repo>#g" -e "s#$main#<repo>#g" -e "s#$HOME#<home>#g" -e "s#/private/tmp#<tmp>#g" -e $'s#\xe2\x80\x94#-#g' > "$out"
