#!/usr/bin/env bash
# Compiles whole generated Android apps with kotlinc, as `bloom build android` would before it assembles an APK: the example apps
# (Demo, LiveChat, Stories) and one app that imports every module of BloomUI (ui/) and BloomSocial (ui/social), the shared code real
# apps (Mention, Gemies) build on. `bloom check --platform android` runs no kotlinc, and the goldens hold one construct each: a
# function of BloomSocial returning a `Length`, or a `Video(player:)` given `.autoplay()`, passed both and broke Mention's APK. Here any
# kotlinc error in the emitter's output, the runtime or a shared module fails the script.
#
# Each app is generated (`bloom build android --generate`) and its Kotlin compiled (`:app:compileDebugKotlin`, one ABI) by GRADLE
# (CI's is `bash .github/scripts/gradle-retrying-downloads.sh`, split into words; by default the Gradle distribution of
# GRADLE_USER_HOME_DIR), with no daemon; extra arguments go to every Gradle run. CI runs it on the `android` job after
# compile-goldens.sh (.github/actions/android-native-check), with that job's Gradle, SDK and dependency cache.
#   APPS="Stories UI" compiler/crates/native/scripts/compile-apps.sh    only those (an example's folder name, or UI)
set -euo pipefail
HERE=$(cd "$(dirname "$0")/.." && pwd)
C=$(cd "$HERE/../../.." && pwd)
GRADLE_HOME_DIR=${GRADLE_USER_HOME_DIR:-${GRADLE_USER_HOME:-$HOME/.gradle}}
export ANDROID_HOME=${ANDROID_HOME:-$HOME/Android/Sdk} ANDROID_SDK_ROOT=${ANDROID_HOME:-$HOME/Android/Sdk}
export GRADLE_USER_HOME=$GRADLE_HOME_DIR
TARGET=${CARGO_TARGET_DIR:-$C/target}
cargo build -q --manifest-path "$C/Cargo.toml" -p bloomc --bin bloom
BLOOM="$TARGET/debug/bloom"
GRADLE=${GRADLE:-$(ls -d "$GRADLE_HOME_DIR"/wrapper/dists/gradle-*-bin/*/gradle-*/bin/gradle | head -1)}
APPS=${APPS:-Demo LiveChat Stories UI}

work=$(mktemp -d "${TMPDIR:-/tmp}/bloom-compile-apps.XXXXXX")
trap 'rm -rf "$work"' EXIT

# The app of every BloomUI and BloomSocial module: each is imported, so each is compiled into it (the modules an app imports are
# its program). The module lists are read from their manifests, so a module added there is held here too.
ui_app() {
  local dir=$work/UIBench modules
  mkdir -p "$dir/Sources/UIBench"
  modules=$(sed -n 's/.*\.module("\([A-Za-z]*\)".*/\1/p' <(grep -o '\.module("[A-Za-z]*"' "$C/ui/Package.bloom" "$C/ui/social/Package.bloom"))
  cat > "$dir/Package.bloom" <<EOF
let package = Package(
  name: "UIBench",
  platforms: [.android(26), .web],
  dependencies: [
    .package("BloomUI", path: "$C/ui"),
    .package("BloomSocial", path: "$C/ui/social"),
  ],
  app: App(id: "so.bloom.uibench", version: "0.1.0", build: 1, displayName: "UIBench"),
  targets: [.app("UIBench", path: "Sources/UIBench", dependencies: ["BloomUI", "BloomSocial"])]
)
EOF
  {
    echo "import Bloom"
    for m in $modules; do echo "import $m"; done
    printf '\nstruct App: View {\n  var body: some View { Text("UIBench") }\n}\n'
  } > "$dir/Sources/UIBench/App.bloom"
  echo "$dir"
}

status=0
for app in $APPS; do
  if [ "$app" = UI ]; then
    dir=$(ui_app)
  else
    # A copy, so the checkout keeps no .bloom/ of its own.
    dir=$work/$app
    cp -R "$C/examples/$app" "$dir"
    # The examples name their dependencies by paths relative to examples/ (`../../ui/social`).
    sed -i.bak "s#path: \"\.\./\.\./#path: \"$C/#g" "$dir/Package.bloom" && rm -f "$dir/Package.bloom.bak"
  fi
  started=$(date +%s)
  if ! (cd "$dir" && "$BLOOM" build android --generate >/dev/null); then
    echo "compile-apps: $app: the Kotlin backend could not emit it" >&2
    status=1
    continue
  fi
  if (cd "$dir/.bloom/native/android" && $GRADLE --no-daemon -q :app:compileDebugKotlin -PbloomArchitectures=arm64-v8a "$@"); then
    echo "compile-apps: $app compiles ($(($(date +%s) - started)) s)"
  else
    echo "compile-apps: $app: kotlinc rejects its generated Kotlin (above)" >&2
    status=1
  fi
done
exit $status
