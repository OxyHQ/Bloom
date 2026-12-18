#!/bin/sh
# Compiles every golden of tests/golden/*.kt with the Kotlin runtime, in one Android module
# (Kotlin 2.2, Compose 1.12): a golden that the emitter writes but kotlinc rejects fails here.
# The bench package's project gives the module (its Gradle files and the runtime); the goldens
# are added beside it, each in its own package. Uses its own GRADLE_USER_HOME and no daemon.
# CI runs it on the `android` job's default variant (.github/actions/android-native-check), with
# that job's Gradle, SDK and dependency cache.
set -e
HERE=$(cd "$(dirname "$0")/.." && pwd)
C=$(cd "$HERE/../../.." && pwd)
W=${GOLDEN_DIR:-$HOME/.local/share/bloom-lang/nativebackend/goldens}
GRADLE_HOME_DIR=${GRADLE_USER_HOME_DIR:-${GRADLE_USER_HOME:-$HOME/.gradle}}
export ANDROID_HOME=${ANDROID_HOME:-$HOME/Android/Sdk} ANDROID_SDK_ROOT=${ANDROID_HOME:-$HOME/Android/Sdk}
export GRADLE_USER_HOME=$GRADLE_HOME_DIR
unset TMPDIR
TARGET=${CARGO_TARGET_DIR:-$C/target}
cargo build -q --manifest-path "$C/Cargo.toml" -p bloom_native
rm -rf "$W/app/src/main/kotlin"
# The standard library's Bloom modules compile through the backend beside the bench (Storage too:
# its externs over BloomStorage's stores; Pasteboard, its externs over the ClipboardManager), Regex
# with Core, Localization and BigInt as an app loads them: the language's `Regex` lands in the package of
# their hand-written externs, which name Kotlin's own in full (`kotlin.text.Regex`) or kotlinc reads
# the language's there (native-screens-search-2). Dialogs too: its host (DialogHost.kt, Compose) and
# the activity that places it. Illustration: its tree and the runtime's Canvas, which the illustration
# goldens draw with. Gallery: the media viewer (Gallery.kt) the gallery cover golden presents. Animation: its timings and
# `bloomMotion` (AnimationModifiers.kt), which `.animation(.fade, v)` plays. The JVM programs' stubs have
# no Compose or ICU.
"$TARGET/debug/bloom-native" emit --target kotlin-compose "$C/examples/NativeBench" --std JSON,Core,Storage,Localization,Regex,BigInt,Validation,Pasteboard,Dialogs,Illustration,Bundle,WebSocket,Gallery,Animation --android-project "$W" --app-id so.bloom.goldens
mkdir -p "$W/app/src/main/kotlin/goldens"
for kt in "$HERE"/tests/golden/*.kt; do
  # A golden with uncovered constructs has TODO()s; it still has to compile.
  cp "$kt" "$W/app/src/main/kotlin/goldens/"
done
# The golden packages (tests/golden-packages/<name>): what only a package of several modules shows, such as a file star-importing
# the runtime's package and another module's (a type of the app named as a runtime class). Each is emitted into its own packages
# (`bloom.<name>.<module>`) beside the goldens.
for pkg in "$HERE"/tests/golden-packages/*/; do
  "$TARGET/debug/bloom-native" emit --target kotlin-compose "$pkg" --out "$W/app/src/main/kotlin/golden-packages/$(basename "$pkg")"
done
# GRADLE: the command to run Gradle with (CI's is `bash .github/scripts/gradle-retrying-downloads.sh`,
# split into words); by default the Gradle distribution of GRADLE_USER_HOME_DIR.
GRADLE=${GRADLE:-$(ls -d "$GRADLE_HOME_DIR"/wrapper/dists/gradle-*-bin/*/gradle-*/bin/gradle | head -1)}
cd "$W"
# Any kotlinc error fails the build, and so this script.
$GRADLE --no-daemon -q compileDebugKotlin "$@"
echo "compile-goldens: $(ls "$HERE"/tests/golden/*.kt | wc -l) goldens and $(ls -d "$HERE"/tests/golden-packages/*/ | wc -l) golden packages compile"
