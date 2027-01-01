#!/usr/bin/env bash
# Self-test of validate-scope.sh, run by the scope job before it classifies.
set -euo pipefail
here="$(cd "$(dirname "$0")" && pwd)"
fail=0
check() { # check <name> <expected families> <expected android> <paths...>
  local name=$1 want_f=$2 want_a=$3
  shift 3
  local out
  out="$(printf '%s\n' "$@" | bash "$here/validate-scope.sh")"
  local got_f got_a
  got_f="$(sed -n 's/^families=//p' <<<"$out")"
  got_a="$(sed -n 's/^android=//p' <<<"$out")"
  if [ "$got_f" != "$want_f" ] || [ "$got_a" != "$want_a" ]; then
    echo "FAIL $name: families=$got_f android=$got_a (want $want_f $want_a)"
    fail=1
  fi
}
ALL=',build,tests,android,'
ALLA='["legacy","default","predictive"]'
check docs-only ',build,' '[]' docs/a.mdx changes/x.md README.md
check data "$ALL" "$ALLA" packages/bloom-data/src/store.ts
check native "$ALL" "$ALLA" android/src/main/App.kt
check mixed "$ALL" "$ALLA" docs/a.mdx src/index.ts
check bloom-src "$ALL" "$ALLA" src/button/Button.tsx
check workflow "$ALL" "$ALLA" .github/workflows/validate.yml docs/a.md
check lockfile "$ALL" "$ALLA" bun.lock
check empty "$ALL" "$ALLA"
[ "$fail" = 0 ] && echo "validate-scope: all cases pass"
exit "$fail"
