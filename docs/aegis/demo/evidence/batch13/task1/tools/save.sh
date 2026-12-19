#!/usr/bin/env bash
# save.sh <name> <command...>: batch 13, task 1. Runs the command from the working copy's root with TMPDIR=/private/tmp,
# saves what it printed (stdout and stderr) and its exit code to docs/aegis/demo/evidence/batch13/task1/<name>.txt, with
# this machine's paths masked as <repo>, <tmp> and <home> and any long dash written as a hyphen, and prints the last lines.
set -u
name="$1"; shift
repo="$(git rev-parse --show-toplevel)"; cd "$repo" || exit 2
main="$(dirname "$(git rev-parse --path-format=absolute --git-common-dir)")"
# a name with a folder in it (breaker/f1-red) is saved under batch13/ itself
case "$name" in */*) out="docs/aegis/demo/evidence/batch13/$name.txt"; mkdir -p "$(dirname "$out")" ;; *) out="docs/aegis/demo/evidence/batch13/task1/$name.txt" ;; esac
tmp="$(mktemp)"
{ echo "\$ $*"; TMPDIR=/private/tmp "$@" 2>&1; echo "exit $?"; } > "$tmp"
sed -e "s#$repo#<repo>#g" -e "s#$main#<repo>#g" -e "s#/private/tmp#<tmp>#g" -e "s#<tmp>/claude-[0-9]*/[^/ ]*/[^/ ]*/scratchpad#<scratch>#g" -e "s#/private/var/folders/[^ /]*/[^ /]*/T#<tmp>#g" -e "s#/var/folders/[^ /]*/[^ /]*/T#<tmp>#g" -e "s#$HOME#<home>#g" -e $'s#\xe2\x80\x94#-#g' "$tmp" > "$out"; rm -f "$tmp"
tail -n 12 "$out"
