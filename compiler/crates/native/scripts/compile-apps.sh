#!/usr/bin/env bash
# Compiles whole generated Android apps with kotlinc, as `bloom build android` would before it assembles an APK: the example apps
# (Demo, LiveChat, Stories) and one app that imports every module of BloomUI (ui/) and BloomSocial (ui/social), the shared code real
# apps (Mention, Gemies) build on. `bloom check --platform android` runs no kotlinc, and the goldens hold one construct each: a
# function of BloomSocial returning a `Length`, or a `Video(player:)` given `.autoplay()`, passed both and broke Mention's APK. Here any
# kotlinc error in the emitter's output, the runtime or a shared module fails the script.
#
# Each app is generated (`bloom build android --generate`) and its Kotlin compiled (`:app:compileDebugKotlin`, one ABI) by GRADLE
# (CI's is `bash .github/scripts/gradle-retrying-downloads.sh`, split into words; by default the Gradle distribution of
# GRADLE_USER_HOME_DIR); extra arguments go to every Gradle run. CI runs it on the `android` job after compile-goldens.sh
# (.github/actions/android-native-check), with that job's Gradle, SDK and dependency cache, in a temporary directory, with no daemon.
#   APPS="Stories UI" compiler/crates/native/scripts/compile-apps.sh    only those (an example's folder name, or UI)
#   compiler/crates/native/scripts/compile-apps.sh --hook                from the pre-push hook (scripts/pre-push.mjs): the toolchain
#     is the environment's, else the owner's under <the folder holding Bloom>/.android-build (jdk, sdk, gradle), else where the
#     tools install it (the SDK in ~/Android/Sdk or ~/Library/Android/sdk, `java` on PATH, Gradle in ~/.gradle). Without a JDK, an
#     Android SDK, Gradle or cargo it FAILS, naming what is missing and where it looked: it never passes having compiled nothing.
#     Why: it looked for the SDK only in ANDROID_HOME and .android-build/sdk, so on a machine whose SDK is in ~/Android/Sdk every
#     push "passed" it in 0.0 s with a warning the hook did not show, and Kotlin errors surfaced only in CI (Bloom #2215).
#
# On the owner's machine (where <the folder holding Bloom>/.android-build exists, or $ANDROID_CHECK_LOCK is set) the Gradle runs go
# one at a time: every repo's Android check (this one, Gemies' and Mention's scripts/check-bloom-against-origin.sh --android) takes
# the same lock, $ANDROID_CHECK_LOCK (default .android-build/android-check.lock: a mkdir directory holding its holder's pid).
# Concurrent Kotlin compiles in one shared daemon ran out of memory (GC overhead limit exceeded) and blocked pushes for an hour. A
# queued run waits its turn; a holder that died is reaped; after $ANDROID_CHECK_LOCK_WAIT minutes (default 45) it FAILS with who
# holds the lock, it never skips. The apps are kept in .android-build/android-check/Bloom-apps (their generated .bloom/ and Gradle's
# build reused, so the compile is incremental), and Gradle runs on the daemon with the heap every repo's check shares
# ($ANDROID_CHECK_GRADLE_HEAP, default 4g; the Kotlin daemon's from the generated project), one warm daemon for all of them.
set -euo pipefail
HERE=$(cd "$(dirname "$0")/.." && pwd)
C=$(cd "$HERE/../../.." && pwd)
say() { echo "compile-apps: $*" >&2; }
hook=false
if [ "${1:-}" = --hook ]; then
  hook=true
  shift
  # A hook inherits GIT_DIR and friends.
  while read -r var; do unset "$var"; done < <(env | sed -n 's/^\(GIT_[A-Z_]*\)=.*/\1/p')
fi
main=$(cd "$(git -C "$C" rev-parse --path-format=absolute --git-common-dir)/.." && pwd)
tools=${OXYHQ_ROOT:-$(dirname "$main")}/.android-build
if $hook; then
  [ -n "${JAVA_HOME:-}" ] || [ ! -x "$tools/jdk/Contents/Home/bin/java" ] || export JAVA_HOME="$tools/jdk/Contents/Home"
  if [ -z "${ANDROID_HOME:-}" ]; then
    for sdk in "${ANDROID_SDK_ROOT:-}" "$tools/sdk" "$HOME/Android/Sdk" "$HOME/Library/Android/sdk"; do
      if [ -n "$sdk" ] && [ -d "$sdk" ]; then
        export ANDROID_HOME="$sdk"
        break
      fi
    done
  fi
  [ -n "${GRADLE_USER_HOME_DIR:-}${GRADLE_USER_HOME:-}" ] || [ ! -d "$tools/gradle" ] || export GRADLE_USER_HOME_DIR="$tools/gradle"
  cannot() {
    say "FAILED: $1, so the Android apps' Kotlin cannot be compiled and the push stops. Install it (or set the variable), then push again."
    exit 1
  }
  { [ -n "${JAVA_HOME:-}" ] || command -v java >/dev/null 2>&1; } || cannot "no JDK (JAVA_HOME, $tools/jdk, \`java\` on PATH)"
  [ -n "${ANDROID_HOME:-}" ] && [ -d "$ANDROID_HOME" ] ||
    cannot "no Android SDK (ANDROID_HOME, ANDROID_SDK_ROOT, $tools/sdk, $HOME/Android/Sdk, $HOME/Library/Android/sdk)"
  command -v cargo >/dev/null 2>&1 || cannot "cargo is not on PATH"
fi
GRADLE_HOME_DIR=${GRADLE_USER_HOME_DIR:-${GRADLE_USER_HOME:-$HOME/.gradle}}
export ANDROID_HOME=${ANDROID_HOME:-$HOME/Android/Sdk} ANDROID_SDK_ROOT=${ANDROID_HOME:-$HOME/Android/Sdk}
export GRADLE_USER_HOME=$GRADLE_HOME_DIR
TARGET=${CARGO_TARGET_DIR:-$C/target}
cargo build -q --manifest-path "$C/Cargo.toml" -p bloomc --bin bloom
BLOOM="$TARGET/debug/bloom"
GRADLE=${GRADLE:-$(ls -d "$GRADLE_HOME_DIR"/wrapper/dists/gradle-*-bin/*/gradle-*/bin/gradle 2>/dev/null | head -1 || true)}
if [ -z "$GRADLE" ]; then
  say "FAILED: no Gradle in $GRADLE_HOME_DIR (set GRADLE, or GRADLE_USER_HOME_DIR to a Gradle home with a distribution)"
  exit 1
fi
APPS=${APPS:-Demo LiveChat Stories UI}
if [ -z "${APPS// /}" ]; then
  say "FAILED: APPS names no app: nothing would be compiled"
  exit 1
fi

# The machine's Android compile lock (the same protocol as Gemies' and Mention's check-bloom-against-origin.sh): a directory made
# with mkdir, which is atomic, holding the pid and start time of its holder and what it does. A holder no longer running is reaped
# (one waiter at a time, under <lock>.reap); a lock without a pid is reaped after 30 min. Waiting longer than
# $ANDROID_CHECK_LOCK_WAIT minutes fails.
held_lock=""
started_of() { ps -o lstart= -p "$1" 2>/dev/null || true; }
lock_stale() {
  local pid
  pid="$(cat "$1/pid" 2>/dev/null || true)"
  if [[ -z "$pid" ]]; then
    [[ -n "$(find "$1" -maxdepth 0 -mmin +30 2>/dev/null)" ]]
  else
    [[ "$(started_of "$pid")" != "$(cat "$1/started" 2>/dev/null || true)" ]]
  fi
}
lock_take() { # lock_take <dir> <what this run does>
  local lock="$1" wait_min="${ANDROID_CHECK_LOCK_WAIT:-45}" start=$SECONDS next=0 pid what
  mkdir -p "$(dirname "$lock")"
  until mkdir "$lock" 2>/dev/null; do
    if lock_stale "$lock"; then
      [[ -z "$(find "$lock.reap" -maxdepth 0 -mmin +1 2>/dev/null)" ]] || rmdir "$lock.reap" 2>/dev/null || true
      if mkdir "$lock.reap" 2>/dev/null; then
        if lock_stale "$lock"; then
          say "reaping $lock, left by pid $(cat "$lock/pid" 2>/dev/null || echo '?') ($(cat "$lock/what" 2>/dev/null || echo '?'))"
          rm -rf "$lock"
        fi
        rmdir "$lock.reap" 2>/dev/null || true
      fi
      continue
    fi
    pid="$(cat "$lock/pid" 2>/dev/null || echo '?')"
    what="$(cat "$lock/what" 2>/dev/null || echo '?')"
    if (( SECONDS - start >= wait_min * 60 )); then
      say "FAILED: $lock is still held after ${wait_min} min, by pid $pid ($what). Nothing was compiled, so the push stops; push again when it is free (if pid $pid is hung, stop it). ANDROID_CHECK_LOCK_WAIT sets the wait in minutes."
      exit 1
    fi
    if (( SECONDS >= next )); then
      say "waiting for $lock: pid $pid holds it ($what); $((SECONDS - start)) s so far, up to ${wait_min} min."
      next=$((SECONDS + 60))
    fi
    sleep 2
  done
  echo $$ >"$lock/pid"
  started_of $$ >"$lock/started"
  echo "$2" >"$lock/what"
  held_lock=$lock
}
lock_release() { [[ -z "$held_lock" || "$(cat "$held_lock/pid" 2>/dev/null || true)" != "$$" ]] || rm -rf "$held_lock"; held_lock=""; }

# bash 3.2 (macOS's) exits 0 on an unbound variable when an EXIT trap is set: only a run that reaches its end passes.
finished=false
if [ -n "${ANDROID_CHECK_LOCK:-}" ] || [ -d "$tools" ]; then
  # The owner's machine: one compile at a time, in kept app folders, on the shared warm daemon with the shared heap.
  trap 'lock_release; [[ $finished == true ]] || exit 1' EXIT
  lock_take "${ANDROID_CHECK_LOCK:-$tools/android-check.lock}" "Bloom $(git -C "$C" rev-parse --short HEAD): compile-apps.sh ($APPS)"
  work=$tools/android-check/Bloom-apps
  mkdir -p "$work"
  export GRADLE_OPTS="${GRADLE_OPTS:+$GRADLE_OPTS }-Dorg.gradle.jvmargs=-Xmx${ANDROID_CHECK_GRADLE_HEAP:-4g}"
  # The Kotlin daemon takes the generated project's arguments (gradle.properties, android.rs: its heap and the 8 MB thread stack
  # Compose's compiler needs), the one source every repo's check reads (Gemies', Mention's and Inbox's check-bloom-against-origin.sh too).
  # A project property set in GRADLE_OPTS replaced them whole and lost -Xss8m (a StackOverflowError on Linux, 2026-12-14).
  gradle_args=()
else
  work=$(mktemp -d "${TMPDIR:-/tmp}/bloom-compile-apps.XXXXXX")
  trap 'rm -rf "$work"; [[ $finished == true ]] || exit 1' EXIT
  gradle_args=(--no-daemon)
fi
# The app of every BloomUI and BloomSocial module: each is imported, so each is compiled into it (the modules an app imports are
# its program). The module lists are read from their manifests and their Module.bloom files, so a module added there is held here too. It is built as the TV
# bundle (`--tv`, docs/tv.mdx), so its activity is the TV host's (the examples' are the phone's).
ui_app() {
  local dir=$work/UIBench modules
  mkdir -p "$dir"
  # Afresh, as the examples are: a kept folder keeps only its .bloom/. A source another branch's run wrote there (a screen of its bench) is not
  # this tree's, and was compiled into it until removed (`Screensaver.bloom`, 2026-12-13, failed every other branch's push).
  find "$dir" -mindepth 1 -maxdepth 1 ! -name .bloom -exec rm -rf {} +
  mkdir -p "$dir/Sources/UIBench"
  # A manifest's `.module("Name")`s, and the modules that declare themselves in a `Sources/<Name>/Module.bloom` (BloomUI's own).
  modules=$(
    sed -n 's/.*\.module("\([A-Za-z]*\)".*/\1/p' <(grep -o '\.module("[A-Za-z]*"' "$C/ui/Package.bloom" "$C/ui/social/Package.bloom")
    for manifest in "$C"/ui/Sources/*/Module.bloom "$C"/ui/social/Sources/*/Module.bloom; do
      [[ -f $manifest ]] && basename "$(dirname "$manifest")"
    done
  )
  cat > "$dir/Package.bloom" <<EOF
let package = Package(
  name: "UIBench",
  platforms: [.android(26), .web],
  dependencies: [
    .package("BloomUI", path: "$C/ui"),
    .package("BloomSocial", path: "$C/ui/social"),
  ],
  app: App(
    id: "so.bloom.uibench", version: "0.1.0", build: 1, displayName: "UIBench", tv: TV(banner: "tv-banner.png"),
    screensaver: Screensaver(screen: "Sources/UIBench/Screensaver.bloom", idle: 300, system: true)
  ),
  targets: [.app("UIBench", path: "Sources/UIBench", dependencies: ["BloomUI", "BloomSocial"])]
)
EOF
  cp "$HERE/scripts/tv-banner.png" "$dir/tv-banner.png"
  {
    echo "import Bloom"
    for m in $modules; do echo "import $m"; done
    # The standard library modules with Kotlin of their own that no example uses are compiled through the bench too: an
    # app links a module only when its code names it.
    # The data module (Data.bloom) is emitted only into an app that reads a keyed query or makes a Mutation: its hooks, its generic
    # class's members and its toasts compile here, with BloomUI's QueryContent drawing the query.
    printf '\nstruct App: View {\n'
    printf '  @Query(key: ["uibench"]) private var count: Int = { signal in 3 }\n'
    printf '  @State private var save = Mutation(success: "Saved", failure: "Failed") { (n: Int) in n * 2 }\n'
    printf '  var body: some View {\n'
    printf '    QueryContent(loading: count.isLoading, failed: count.isFailed, retry: { try? await count.refetch() }, skeleton: Text("…")) {\n'
    printf '      Text("UIBench \\(count.value ?? 0)").onPress { save.start(1) }\n'
    printf '    }\n    .task {\n'
    printf '      let vault = SecretVault(name: "uibench")\n'
    printf '      try? await vault.put(SecureRandom.bytes(32), for: "k", policy: .thisDeviceOnly)\n'
    printf '      let _ = try? await vault.get("k")\n      let _ = try? await vault.keys()\n'
    printf '      try? await vault.delete("k")\n      try? await vault.wipe()\n'
    printf '      let _ = InstalledApps.isInstalled(android: "so.oxy.allo", ios: "allo")\n'
    # AudioStream's externs (AudioStreamExterns.kt, PcmStream.kt): the voice path, its stop reasons and its output mute.
    printf '      let call = AudioStream(onFrame: { _ in }, onStopped: { reason in let _ = reason.rawValue })\n'
    printf '      if await call.start(cancellation: Task.signal) == .started { call.setOutputMuted(true) }\n'
    printf '      let _ = await call.interrupt()\n      let _ = call.stopReason\n      call.stop()\n'
    printf '      let device = Device.current\n'
    printf '      let _ = "\\(device.platform.rawValue) \\(device.os.displayName) \\(device.osVersion ?? "") \\(device.model ?? "") \\(device.browser?.family.displayName ?? "") \\(device.browser?.version ?? "")"\n'
    printf '      let people = (try? await DeviceContacts.search("An", limit: 3)) ?? []\n'
    printf '      let week = (try? await DeviceCalendar.events(from: Date.now, to: Date.now.adding(.days(7)))) ?? []\n'
    printf '      let _ = "\\(people.first?.name ?? "") \\(people.first?.phoneNumbers.count ?? 0) \\(week.first?.title ?? "") \\(week.first?.allDay ?? false)"\n'
    printf '      if let clip = URL.parse("file:///uibench.mp4") {\n'
    printf '        let _ = await MediaRender.transcode(clip, maxShortSide: 720, bitrate: 2500000)\n      }\n'
    # Sound's externs (SoundPlayerExterns.kt): a packed sound or an address, by MediaPlayer, for each use.
    printf '      let ring = SoundPlayer("uibench", use: .ringtone, loops: true, onEnded: {})\n      ring.play()\n      ring.stop()\n'
    printf '      let stopOpens = Notifications.onOpen { _ in }\n      defer { stopOpens() }\n'
    printf '      let stopTokens = Notifications.onPushTokenChange { _ in }\n      defer { stopTokens() }\n'
    printf '      let _ = await Notifications.pushToken()\n      await Notifications.setBadge(0)\n'
    # BottomAccessory's externs (BottomAccessoryExterns.kt): a view handed to the bottom toolbar's channel as a composable.
    printf '      BottomAccessory.show("uibench") { Text("UIBench").padding(.sm) }\n      BottomAccessory.hide("uibench")\n'
    printf '      if let blob = URL.parse("https://cdn.example.com/blob") {\n'
    printf '        if let file = try? await FileBytes.fetch(blob, headers: ["A": "b"], name: "a", mimeType: "", cancellation: Task.signal, onProgress: { _ in }) {\n'
    printf '          let slice = (try? await FileBytes.read(file.url, offset: 0, length: (try? await FileBytes.size(of: file.url)) ?? 0)) ?? ""\n'
    printf '          if let writer = try? await FileWriter.create(name: "b", mimeType: "image/jpeg") {\n'
    printf '            try? await writer.append(slice)\n            let _ = try? await writer.finish()\n            await writer.discard()\n          }\n'
    printf '          let _ = try? await FileBytes.save(file.url, name: "a", mimeType: "")\n'
    printf '          let _ = BlurHash.image((try? await BlurHash.encode(file.url)) ?? "")\n          file.release()\n'
    printf '        }\n      }\n'
    printf '    }\n  }\n}\n'
  } > "$dir/Sources/UIBench/App.bloom"
  # Every view of the standard library (scripts/StdViews.bloom, which iOS apps' NativeBench draws too): a standard library view is emitted
  # only into an app that draws it, and no BloomUI module draws some of them on Android.
  cp "$HERE/scripts/StdViews.bloom" "$dir/Sources/UIBench/StdViews.bloom"
  # A screensaver drawn by the app's host and as the system's (docs/screensaver.mdx): the activity's host and the dream compile here.
  cat > "$dir/Sources/UIBench/Screensaver.bloom" <<'SCREENSAVER'
public struct Screensaver: View {
  @Environment(\.screensaver) private var screensaver
  public var body: some View {
    VStack {
      Text(screensaver?.host == .system ? "system" : "app").burnInDrift()
      Text(ScreensaverSettings.shared.isEnabled ? "on" : "off").onPress { ScreensaverSettings.shared.setEnabled(false) }
    }
    .keepAwake()
  }
}
SCREENSAVER
  echo "$dir"
}

status=0
for app in $APPS; do
  form=()
  project=android
  if [ "$app" = UI ]; then
    dir=$(ui_app)
    form=(--tv)
    project=android-tv
  else
    # A copy, so the checkout keeps no .bloom/ of its own; a kept folder keeps its own .bloom/ (the generated project and its
    # build) and takes everything else afresh.
    dir=$work/$app
    mkdir -p "$dir"
    find "$dir" -mindepth 1 -maxdepth 1 ! -name .bloom -exec rm -rf {} +
    (cd "$C/examples/$app" && tar --exclude .bloom -cf - .) | (cd "$dir" && tar -xf -)
    # The examples name their dependencies by paths relative to examples/ (`../../ui/social`).
    sed -i.bak "s#path: \"\.\./\.\./#path: \"$C/#g" "$dir/Package.bloom" && rm -f "$dir/Package.bloom.bak"
  fi
  started=$(date +%s)
  if ! (cd "$dir" && "$BLOOM" build android --generate ${form[@]+"${form[@]}"} >/dev/null); then
    echo "compile-apps: $app: the Kotlin backend could not emit it" >&2
    status=1
    continue
  fi
  if (cd "$dir/.bloom/native/$project" && $GRADLE ${gradle_args[@]+"${gradle_args[@]}"} -q :app:compileDebugKotlin -PbloomArchitectures=arm64-v8a "$@"); then
    echo "compile-apps: $app compiles ($(($(date +%s) - started)) s)"
  else
    echo "compile-apps: $app: kotlinc rejects its generated Kotlin (above)" >&2
    status=1
  fi
done
finished=true
exit $status
