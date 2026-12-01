#!/usr/bin/env bash
# Which Validate Bloom job families a pull request needs, from the paths it changes
# (one per line on stdin). Prints two GITHUB_OUTPUT lines:
#   families=,build,language,...,   (comma-wrapped so `contains(…, ',language,')` is exact)
#   android=["legacy","default","predictive"]   (the android matrix)
#
# Pull requests only: a merge group, a push and a dispatch never ask, and run
# everything (that is the safety net). Anything not positively classified below
# means the full suite, and so does an empty list (an unreadable diff).
#
#   docs      docs/, changes/, any *.md or *.mdx       -> build (Biome, changelog, types)
#   compiler  the language compiler (Rust crates incl. the Kotlin backend crates/native,
#             its stdlib, tests, npm platform packages)
#                                                       -> build, language (cargo, clippy, the
#                                                          compiled-vs-interpreted parity), android
#                                                          default only (the Kotlin goldens compile
#                                                          with kotlinc, their programs and the
#                                                          stdlib's native modules run on the JVM)
#             Not the React/DOM parity (its jest config ignores the compiler), the web
#             bundle, the jest shards (ts-jest over src/) or the RN-only Android variants.
#   language  the language's TypeScript and DOM, Bloom data, the codemod and the
#             grammars
#                                                       -> build, language, language-bundle,
#                                                          language-parity
#   anything else (src/, android/, ios/, scripts/, .github/, a lockfile, …) -> everything
set -euo pipefail

all_families=',build,language,language-bundle,language-parity,tests,android,'
all_android='["legacy","default","predictive"]'

docs=0 native=0 language=0 full=0 count=0
while IFS= read -r path || [ -n "$path" ]; do
  [ -z "$path" ] && continue
  count=$((count + 1))
  case "$path" in
    docs/* | changes/* | *.md | *.mdx) docs=1 ;;
    packages/bloom-language-compiler/*) native=1 ;;
    packages/bloom-language/* | packages/bloom-data/* | packages/bloom-language-codemod/* | \
      packages/tree-sitter-bloom/* | packages/bloom-tmlanguage/* | packages/highlightjs-bloom/* | \
      packages/prism-bloom/* | packages/bloom-vscode/*)
      language=1
      ;;
    *) full=1 ;;
  esac
done

if [ "$full" = 1 ] || [ "$count" = 0 ]; then
  echo "families=$all_families"
  echo "android=$all_android"
  exit 0
fi

families=',build,'
android='[]'
if [ "$native" = 1 ] || [ "$language" = 1 ]; then families+='language,'; fi
if [ "$language" = 1 ]; then families+='language-bundle,language-parity,'; fi
if [ "$native" = 1 ]; then
  families+='android,'
  android='["default"]'
fi
echo "families=$families"
echo "android=$android"
