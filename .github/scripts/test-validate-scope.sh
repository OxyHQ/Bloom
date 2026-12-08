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
ALL=',build,language,android,'
ALLA='["default"]'
check docs-only ',build,' '[]' docs/a.mdx changes/x.md README.md
check native-only ',build,language,android,' '["default"]' compiler/crates/native/src/kotlin.rs
check native+docs ',build,language,android,' '["default"]' compiler/crates/native/src/kotlin.rs changes/k.md
check web-runtime ',build,language,' '[]' runtime/web/src/view.ts
check grammar ',build,language,' '[]' tools/tree-sitter-bloom/grammar.js
check native+web ',build,language,android,' '["default"]' compiler/crates/native/src/a.rs runtime/web/src/x.ts
check stdlib ',build,language,android,' '["default"]' stdlib/Bloom/Text.bloom
check ui ',build,language,android,' '["default"]' ui/Sources/Deck/Deck.bloom
check workflow "$ALL" "$ALLA" .github/workflows/validate.yml docs/a.md
check lockfile "$ALL" "$ALLA" bun.lock
check cargo "$ALL" "$ALLA" Cargo.lock
check empty "$ALL" "$ALLA"
[ "$fail" = 0 ] && echo "validate-scope: all cases pass"
exit "$fail"
