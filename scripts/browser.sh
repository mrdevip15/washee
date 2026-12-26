#!/usr/bin/env bash
# Uji di Chrome sungguhan terhadap server sungguhan, semuanya bersamaan. Pemakaian: bash scripts/browser.sh [nama...]
# WEB_DIR = folder hasil build web yang diuji (bawaan build/web).
cd "$(dirname "$0")/.." || exit 1
names=("$@")
[ ${#names[@]} = 0 ] && names=(setup offline two-devices update screens print)
out=$(mktemp -d)
for name in "${names[@]}"; do (npx tsx "tests/browser/$name.ts" >"$out/$name.log" 2>&1; echo $? >"$out/$name.code") & done
wait
bad=0
for name in "${names[@]}"; do
  [ "$(cat "$out/$name.code")" = 0 ] || bad=1
  cat "$out/$name.log"
done
rm -rf "$out"
exit $bad
