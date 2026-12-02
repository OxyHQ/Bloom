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
ALL=',build,language,language-bundle,language-parity,tests,android,'
ALLA='["legacy","default","predictive"]'
check docs-only ',build,' '[]' docs/a.mdx changes/x.md README.md
check native-only ',build,language,android,' '["default"]' packages/bloom-language-compiler/crates/native/src/kotlin.rs
check native+docs ',build,language,android,' '["default"]' packages/bloom-language-compiler/crates/native/src/kotlin.rs changes/k.md
check language-ts ',build,language,language-bundle,language-parity,' '[]' packages/bloom-language/src/dom/view.ts
check grammar ',build,language,language-bundle,language-parity,' '[]' packages/tree-sitter-bloom/grammar.js
check native+language ',build,language,language-bundle,language-parity,android,' '["default"]' \
  packages/bloom-language-compiler/crates/native/src/a.rs packages/bloom-language/src/x.ts
check compiler-crate ',build,language,android,' '["default"]' packages/bloom-language-compiler/crates/lang/src/lib.rs packages/bloom-language-compiler/Cargo.lock
check compiler-stdlib ',build,language,android,' '["default"]' packages/bloom-language-compiler/stdlib/Bloom/Text.bloom
check stdlib-native "$ALL" "$ALLA" scripts/native-check/stdlib-native/src/main/A.kt
check bloom-src "$ALL" "$ALLA" src/button/Button.tsx
check workflow "$ALL" "$ALLA" .github/workflows/validate.yml docs/a.md
check lockfile "$ALL" "$ALLA" bun.lock
check empty "$ALL" "$ALLA"
[ "$fail" = 0 ] && echo "validate-scope: all cases pass"
exit "$fail"
