#!/usr/bin/env bash
# The Actions cache entry for the Android gate's Gradle dependency cache, as step outputs: the
# Gradle version it runs, the cached path, the key and the prefix that restores the newest older
# entry when the key misses.
#   bash .github/scripts/gradle-dependency-cache.sh default >> "$GITHUB_OUTPUT"
#
# The key hashes what decides the resolved set: the versions of the generated Compose project
# (AGP, Kotlin, Compose), which are compiler/crates/native/src/android.rs's.
set -euo pipefail

variant="${1:?usage: $0 default}"
case "${variant}" in
  default) gradle=9.4.1 ;;
  *)
    echo "unknown Android variant: ${variant}" >&2
    exit 2
    ;;
esac

inputs="$(git ls-files -s -- 'compiler/crates/native/src/android.rs' | sha256sum | cut -c1-32)"
prefix="gradle-modules-${variant}-gradle-${gradle}-"

echo "gradle-version=${gradle}"
# One literal for every restore and save: actions/cache versions an entry by
# the path text, so `$HOME/...` and `~/...` would be different entries.
echo 'path=~/.gradle/caches/modules-2'
echo "key=${prefix}${inputs}"
echo "restore-prefix=${prefix}"
