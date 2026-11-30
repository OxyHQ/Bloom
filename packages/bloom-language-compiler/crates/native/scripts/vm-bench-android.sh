#!/usr/bin/env bash
# The Bloom VM's bench APK (ADR 0004 D4): `so.oxy.bloom.vmbench`, a patchable store build of the
# bench package (scripts/vm-bench-package.sh) with its own Bloom IR as assets, and an activity that
# runs tests/jvm/vm/VMBench.kt's workloads on ART (tests/android/vm-bench/MainActivity.kt). No
# network permission. Prints the APK's path.
#   [BLOOM_IR=<bloom>] [PROFILEABLE=1] scripts/vm-bench-android.sh
# Builds under ~/.cache (VM_WORK); Gradle runs with --no-daemon, under `hangar run`'s memory gate.
set -euo pipefail
HERE=$(cd "$(dirname "$0")/.." && pwd)
C=$(cd "$HERE/../.." && pwd)
T=${CARGO_TARGET_DIR:-$C/target}
if [ -z "${BLOOM_NATIVE:-}" ] || [ -z "${BLOOM:-}" ]; then
  cargo build -q --release --manifest-path "$C/Cargo.toml" -p bloom_native -p bloomc
  BLOOM_NATIVE=${BLOOM_NATIVE:-$T/release/bloom-native}
  BLOOM=${BLOOM:-$T/release/bloom}
fi
NB=${NATIVE_BACKEND_HOME:-$HOME/.local/share/bloom-lang/nativebackend}
GRADLE=${GRADLE:-$(find "$NB/gradle-home/wrapper/dists" -path '*gradle-9.4.1/bin/gradle' | head -1)}
export ANDROID_HOME=${ANDROID_HOME:-$HOME/Android/Sdk} ANDROID_SDK_ROOT=${ANDROID_SDK_ROOT:-$HOME/Android/Sdk}
export GRADLE_USER_HOME=${GRADLE_USER_HOME:-$NB/gradle-home} GRADLE_RO_DEP_CACHE=${GRADLE_RO_DEP_CACHE:-$HOME/.gradle/caches}
WORK=${VM_WORK:-$HOME/.cache/bloom-vm-android/apk}
ID=so.oxy.bloom.vmbench
mkdir -p "$WORK"
"$HERE/scripts/vm-bench-package.sh" "$WORK/pkg" --views
# BLOOM_IR: the `bloom` whose lowering writes the patch (default: BLOOM). View bodies need #1191's,
# which lowers them from the tree the Kotlin backend compiles.
rm -rf "$WORK/ir" && (cd "$WORK/pkg" && "${BLOOM_IR:-$BLOOM}" ir --platform android --out "$WORK/ir" 2>&1 | tail -1)
P=$WORK/project
rm -rf "$P/app/src/main/kotlin" "$P/app/src/main/assets"
"$BLOOM_NATIVE" emit --target kotlin-compose "$WORK/pkg" --std JSON,Core,Time,URL --patchable --android-project "$P" --app-id "$ID" 2>&1 | grep -v '^bloom-native: emitted'
K=$P/app/src/main/kotlin/so/oxy/bloom/vmbench
cp "$HERE/tests/android/vm-bench/MainActivity.kt" "$K/MainActivity.kt"
{ echo "package $ID"; echo; cat "$HERE/tests/jvm/vm/VMBench.kt"; } > "$K/VMBench.kt"
# The bench reaches no network.
sed -i '/android.permission.INTERNET/d' "$P/app/src/main/AndroidManifest.xml"
# PROFILEABLE=1: `simpleperf` from the shell may profile it (a release build, not debuggable).
if [ "${PROFILEABLE:-}" = 1 ]; then
  sed -i 's|^\(  <application[^>]*>\)$|\1\n    <profileable android:shell="true" />|' "$P/app/src/main/AndroidManifest.xml"
fi
mkdir -p "$P/app/src/main/assets"
cp "$WORK/ir/"*.blir "$P/app/src/main/assets/"
node "$HERE/tests/jvm/vm/page.mjs" "$P/app/src/main/assets/page200.json"
unset TMPDIR
(cd "$P" && hangar run --on local --mem 6G -- "$GRADLE" --no-daemon -q assembleRelease)
echo "$P/app/build/outputs/apk/release/app-release.apk"
