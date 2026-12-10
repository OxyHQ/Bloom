#!/usr/bin/env bash
# Which Validate Bloom job families a pull request needs, from the paths it changes
# (one per line on stdin). Prints two GITHUB_OUTPUT lines:
#   families=,build,language,android,   (comma-wrapped so `contains(…, ',language,')` is exact)
#   android=["default"]   (the android matrix)
#
# Pull requests only: a merge group, a push and a dispatch never ask, and run
# everything (that is the safety net). Anything not positively classified below
# means the full suite, and so does an empty list (an unreadable diff).
#
#   docs      docs/, changes/, any *.md or *.mdx        -> build (Biome, the changelog check)
#   native    the compiler, the standard library, BloomUI, the Android runtime, the examples
#                                                        -> build, language, android (the Kotlin
#                                                           goldens and the example apps compile
#                                                           with kotlinc, the goldens' programs run
#                                                           on the JVM)
#   language  the web runtime, the editor model, the theme engine and the tools
#                                                        -> build, language
#   anything else (.github/, scripts/, a lockfile, …)    -> everything
set -euo pipefail

all_families=',build,language,android,'
all_android='["default"]'

docs=0 native=0 language=0 full=0 count=0
while IFS= read -r path || [ -n "$path" ]; do
  [ -z "$path" ] && continue
  count=$((count + 1))
  case "$path" in
    docs/* | changes/* | *.md | *.mdx) docs=1 ;;
    compiler/* | stdlib/* | ui/* | runtime/android/* | runtime/assets/* | examples/*) native=1 ;;
    runtime/web/* | runtime/editor-model/* | runtime/theme-engine/* | runtime/ios/* | tools/*) language=1 ;;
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
if [ "$native" = 1 ]; then
  families+='android,'
  android='["default"]'
fi
echo "families=$families"
echo "android=$android"
