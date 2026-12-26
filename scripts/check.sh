#!/usr/bin/env bash
# Semua tes sekaligus: dibagi menurut berkas, di database dalam memori dan di PostgreSQL asli. Pemakaian: bash scripts/check.sh [lite|pg|all]
cd "$(dirname "$0")/.." || exit 1
which=${1:-all}
out=$(mktemp -d)
run() { "${@:2}" >"$out/$1.log" 2>&1; echo $? >"$out/$1.code"; }
[ "$which" != pg ] && for i in 1 2 3; do run "lite-$i" npx vitest run --shard=$i/3 --maxWorkers=2 & done
[ "$which" != lite ] && for i in 1 2; do run "pg-$i" node --env-file=.env.test node_modules/vitest/vitest.mjs run --shard=$i/2 --maxWorkers=2 & done
run types npx tsc --noEmit &
wait
bad=0
for code in "$out"/*.code; do
  name=$(basename "$code" .code)
  if [ "$(cat "$code")" = 0 ]; then echo "ok    $name $(grep -E '^ +Tests ' "$out/$name.log")"; else bad=1; echo "GAGAL $name"; grep -vE '^\s*$' "$out/$name.log" | head -60; fi
done
rm -rf "$out"
exit $bad
