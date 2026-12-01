#!/usr/bin/env bash
# The patch gate's two APKs (ADR 0004 D4: "a patch ships only if the patched build passes the same
# Pixel 8a gates as the store build"): NativeBench (examples/NativeBench) as a patchable store
# build, `so.oxy.bloom.vmbench` with no network permission, and the same build carrying a patch.
#
# The patch is the product's own path: `bloom abi` records the store build, `bloom patch` compiles
# a patch against it, `bloom-native read-patch` reads the package as a device does, and the APK
# binds its modules at a cold start (tests/android/vm-gate/MainActivity.kt). So that both APKs run
# the same program, the patch's functions keep their source: the store record is resealed with
# their bodies marked changed, which is what `bloom patch` diffs (PATCH, by default every guarded
# logic function the IR lowers and the bindings can link).
#   [PATCH=sym,sym…] [LOAD=background|boot|boot-background] [FIXTURE_IMAGES=<inlined FixtureImages.bloom>] [PROFILEABLE=1] scripts/vm-gate-android.sh
# LOAD: how the patched APK binds at a cold start (tests/android/vm-gate/MainActivity.kt): off the
# main thread then at the first safe point (a safe-point patch, the default), or before setContent.
# Prints the two APKs' paths: store, then patched. Builds under ~/.cache (VM_WORK); Gradle runs with
# --no-daemon, under `hangar run`'s memory gate.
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
WORK=${VM_WORK:-$HOME/.cache/bloom-vm-android/gate}
ID=so.oxy.bloom.vmbench
PATCH=${PATCH:-'Feed.Post$age,Feed.Post$liked,Feed.makePost,Settings.Prefs$isOn,Settings.Prefs$setting,Settings.loadPrefs'}
# The pictures inlined as data: URLs (fixture_images.py --inline), so no network is measured: the
# device lane's copy by default, the same bytes the store-build gates were measured with.
IMAGES=${FIXTURE_IMAGES:-$NB/NativeBench/Sources/Feed/FixtureImages.bloom}
mkdir -p "$WORK"
rm -rf "$WORK/pkg" && cp -r "$C/examples/NativeBench" "$WORK/pkg" && rm -rf "$WORK/pkg/.bloom"
grep -q 'data:image' "$IMAGES" || { echo "$IMAGES: not inlined (fixture_images.py --inline)" >&2; exit 1; }
cp "$IMAGES" "$WORK/pkg/Sources/Feed/FixtureImages.bloom"

# The store build's record, and the patch against it.
(cd "$WORK/pkg" && "$BLOOM" abi --platform android --out "$WORK/abi.json" | tail -1)
python3 - "$WORK/abi.json" "$WORK/abi-marked.json" "$PATCH" <<'EOF'
import hashlib, json, sys
src, out, names = sys.argv[1], sys.argv[2], sys.argv[3].split(',')
abi = json.load(open(src))
def seal(a):
    b = {k: v for k, v in a.items() if k != 'id'}
    return hashlib.sha256(json.dumps(b, sort_keys=True, separators=(',', ':'), ensure_ascii=False).encode()).hexdigest()
assert seal(abi) == abi['id'], 'the canonical form changed: reseal as abi.rs does'
for n in names:
    abi['functions'][n]['body'] = '0' * 64
abi['id'] = seal(abi)
json.dump(abi, open(out, 'w'), indent=2)
EOF
rm -rf "$WORK/patch" "$WORK/patch-blir"
(cd "$WORK/pkg" && "$BLOOM" patch --abi "$WORK/abi-marked.json" --out "$WORK/patch")
"$BLOOM_NATIVE" read-patch "$WORK/patch" --out "$WORK/patch-blir"

# One project, built twice: the store APK, then the same with the patch's modules as assets.
P=$WORK/project
rm -rf "$P/app/src/main/kotlin" "$P/app/src/main/assets"
"$BLOOM_NATIVE" emit --target kotlin-compose "$WORK/pkg" --std JSON,Core,Time,URL --patchable --android-project "$P" --app-id "$ID" 2>&1 | grep -v '^bloom-native: emitted'
cp "$HERE/tests/android/vm-gate/MainActivity.kt" "$P/app/src/main/kotlin/so/oxy/bloom/vmbench/MainActivity.kt"
sed -i '/android.permission.INTERNET/d' "$P/app/src/main/AndroidManifest.xml"
# PROFILEABLE=1: `simpleperf` from the shell may profile both APKs (release builds, not debuggable).
if [ "${PROFILEABLE:-}" = 1 ]; then
  sed -i 's|^\(  <application[^>]*>\)$|\1\n    <profileable android:shell="true" />|' "$P/app/src/main/AndroidManifest.xml"
  grep -q profileable "$P/app/src/main/AndroidManifest.xml" || { echo "no <application> line to mark profileable" >&2; exit 1; }
fi
unset TMPDIR
build() {
  (cd "$P" && hangar run --on local --mem 6G -- "$GRADLE" --no-daemon -q assembleRelease)
  cp "$P/app/build/outputs/apk/release/app-release.apk" "$WORK/$1.apk"
}
build store
mkdir -p "$P/app/src/main/assets/patch" && cp "$WORK/patch-blir/"*.blir "$P/app/src/main/assets/patch/"
echo "${LOAD:-background}" > "$P/app/src/main/assets/patch/load.txt"
# The manifest's functions: what a background boot binds pending before the load.
python3 -c 'import json,sys; print("\n".join(f["symbol"] for f in json.load(open(sys.argv[1]))["functions"]))' "$WORK/patch/manifest.json" > "$P/app/src/main/assets/patch/symbols.txt"
build patched
echo "$WORK/store.apk"
echo "$WORK/patched.apk"
