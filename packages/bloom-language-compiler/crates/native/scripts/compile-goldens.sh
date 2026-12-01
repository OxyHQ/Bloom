#!/bin/sh
# Compiles every golden of tests/golden/*.kt with the Kotlin runtime, in one Android module
# (Kotlin 2.2, Compose 1.12): a golden that the emitter writes but kotlinc rejects fails here.
# The bench package's project gives the module (its Gradle files and the runtime); the goldens
# are added beside it, each in its own package. Uses its own GRADLE_USER_HOME and no daemon.
# CI runs it on the `android` job's default variant (.github/actions/android-native-check), with
# that job's Gradle, SDK and dependency cache.
set -e
HERE=$(cd "$(dirname "$0")/.." && pwd)
C=$(cd "$HERE/../.." && pwd)
W=${GOLDEN_DIR:-$HOME/.local/share/bloom-lang/nativebackend/goldens}
GRADLE_HOME_DIR=${GRADLE_USER_HOME_DIR:-$HOME/.local/share/bloom-lang/nativebackend/gradle-home}
export ANDROID_HOME=${ANDROID_HOME:-$HOME/Android/Sdk} ANDROID_SDK_ROOT=${ANDROID_HOME:-$HOME/Android/Sdk}
export GRADLE_USER_HOME=$GRADLE_HOME_DIR
unset TMPDIR
TARGET=${CARGO_TARGET_DIR:-$C/target}
cargo build -q --manifest-path "$C/Cargo.toml" -p bloom_native
rm -rf "$W/app/src/main/kotlin"
# The standard library's Bloom modules compile through the backend beside the bench; Data brings its
# runtime (the data layer, its externs and its Compose hooks).
"$TARGET/debug/bloom-native" emit --target kotlin-compose "$C/examples/NativeBench" --std JSON,Core,Data --android-project "$W" --app-id so.bloom.goldens
# The keyed-queries program test/keyed-queries.test.tsx renders (format-app's KeyedQueries.bloom), its
# own package beside the bench: a view's `@Query(key:)` on the Compose hooks, a `QuerySpec`, a `Mutation`.
KQ=$(mktemp -d)
mkdir -p "$KQ/pkg/Sources/App"
cp "$C/test/packages/format-app/Sources/App/KeyedQueries.bloom" "$KQ/pkg/Sources/App/"
printf 'let package = Package(\n  name: "KeyedQueries",\n  platforms: [.android(26)],\n  targets: [.module("App")]\n)\n' > "$KQ/pkg/Package.bloom"
"$TARGET/debug/bloom-native" emit --target kotlin-compose "$KQ/pkg" --std Data --out "$KQ/out"
mkdir -p "$W/app/src/main/kotlin/keyedqueries"
cp -r "$KQ/out/bloom" "$W/app/src/main/kotlin/keyedqueries/"
rm -rf "$KQ"
mkdir -p "$W/app/src/main/kotlin/goldens"
for kt in "$HERE"/tests/golden/*.kt; do
  # A golden with uncovered constructs has TODO()s; it still has to compile.
  cp "$kt" "$W/app/src/main/kotlin/goldens/"
done
# GRADLE: the command to run Gradle with (CI's is `bash .github/scripts/gradle-retrying-downloads.sh`,
# split into words); by default the Gradle distribution of GRADLE_USER_HOME_DIR.
GRADLE=${GRADLE:-$(ls -d "$GRADLE_HOME_DIR"/wrapper/dists/gradle-*-bin/*/gradle-*/bin/gradle | head -1)}
cd "$W"
# Any kotlinc error fails the build, and so this script.
$GRADLE --no-daemon -q compileDebugKotlin "$@"
echo "compile-goldens: $(ls "$HERE"/tests/golden/*.kt | wc -l) goldens compile"
