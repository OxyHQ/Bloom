#!/usr/bin/env bash
# The TypeScript backend's runtime tests, on the Kotlin backend: each program of tests/jvm/<name>
# (format-app's InPlace.bloom and IntBits.bloom, the key_paths fixture; the behaviour program is
# format-app's own files, below) is emitted, compiled with the runtime's std files it
# calls (Std.kt, Builtins.kt, InPlace.kt) and the JVM stubs, and run by its harness
# (tests/jvm/<Name>Conformance.kt) against the TypeScript test's values.
# PROGRAM: one program's name (`http-stream`), run alone.
# BLOOM_NATIVE: the bloom-native binary (default: built from this checkout, in CARGO_TARGET_DIR).
# Uses the Kotlin compiler from the Gradle cache (GRADLE_USER_HOME_DIR, else GRADLE_USER_HOME, else ~/.gradle).
set -euo pipefail
HERE=$(cd "$(dirname "$0")/.." && pwd)
# The repository root: the platform runtimes are runtime/<platform>, beside compiler/.
ROOT=$(cd "$HERE/../../.." && pwd)
C=$(cd "$HERE/../.." && pwd)
if [ -z "${BLOOM_NATIVE:-}" ]; then
  cargo build -q --manifest-path "$C/../Cargo.toml" -p bloom_native
  BLOOM_NATIVE="${CARGO_TARGET_DIR:-$C/../target}/debug/bloom-native"
fi
G=${GRADLE_USER_HOME_DIR:-${GRADLE_USER_HOME:-$HOME/.gradle}}/caches/modules-2/files-2.1
jar() { find "$G/$1" -name "*.jar" ! -name "*sources*" | sort | tail -1; }
STDLIB=$(jar org.jetbrains.kotlin/kotlin-stdlib/2.2.10)
COROUTINES=$(jar org.jetbrains.kotlinx/kotlinx-coroutines-core-jvm)
CP="$(jar org.jetbrains.kotlin/kotlin-compiler-embeddable/2.2.10):$STDLIB:$(jar org.jetbrains.kotlin/kotlin-script-runtime/2.2.10):$(jar org.jetbrains.kotlin/kotlin-reflect/1.6.10):$(jar org.jetbrains.kotlin/kotlin-daemon-embeddable/2.2.10):$(jar org.jetbrains.intellij.deps/trove4j):$COROUTINES:$(jar org.jetbrains/annotations/13.0)"
OUT=$(mktemp -d)
trap 'rm -rf "$OUT"' EXIT
STD="$ROOT/runtime/android/so/oxy/bloom/std"
status=0
# The TypeScript tests' own programs (test/packages/format-app/Sources/App/<Name>.bloom, run by
# test/<name>.test.ts), copied into one package, so both backends are held to the same source and
# the harness (tests/jvm/BehaviourConformance.kt) to the TypeScript test's values.
BEHAVIOUR="Observers PropertyWrappers Mutating Setters Subscripts AssociatedTypes Collections Dictionaries
  CatchPatterns Comparables LazyVars Operators Overloads OverloadsUse ProtocolExtensions Ranges Slices
  Statics StaticVars ThrowingFunctions Tuples NumberConversions"
mkdir -p "$OUT/behaviour-pkg/Sources/Behaviour"
printf 'let package = Package(\n  name: "BehaviourJvm",\n  platforms: [.android(26)],\n  targets: [.module("Behaviour")]\n)\n' > "$OUT/behaviour-pkg/Package.bloom"
for name in $BEHAVIOUR; do
  cp "$C/test/packages/format-app/Sources/App/$name.bloom" "$OUT/behaviour-pkg/Sources/Behaviour/"
done
cp "$HERE/tests/jvm/behaviour/"*.bloom "$OUT/behaviour-pkg/Sources/Behaviour/"
# actor-reentrancy: core19's ActorReentrancy.bloom (format-app's, #1167), with the standard
# library's Concurrency compiled beside it and its externs (ConcurrencyExterns.kt): an actor is
# serialised and re-entrant at `await`, as Swift's is.
# main-actor: format-app's MainActorLane.bloom (copied in, so both backends run one source), with
# Concurrency and the main actor's runtime (MainActor.kt); its harness is the main thread's dispatcher.
# regex: format-app's RegexSwift.bloom (test/regex-swift.test.ts's program), with the standard
# library's Regex compiled beside it and its externs (RegexExterns.kt).
mkdir -p "$OUT/regex-pkg/Sources/RegexSwift"
printf 'let package = Package(\n  name: "RegexJvm",\n  platforms: [.android(26)],\n  targets: [.module("RegexSwift")]\n)\n' > "$OUT/regex-pkg/Package.bloom"
cp "$C/test/packages/format-app/Sources/App/RegexSwift.bloom" "$OUT/regex-pkg/Sources/RegexSwift/"
for program in in-place:InPlaceConformance int-bits:IntBitsConformance key-paths:KeyPathsConformance records:RecordsConformance behaviour:BehaviourConformance actor-reentrancy:ActorReentrancyConformance traps:TrapsConformance logger:LoggerConformance main-actor:MainActorConformance regex:RegexConformance codable:CodableConformance dialogs:DialogsConformance http-stream:HttpStreamConformance websocket:WebSocketConformance; do
  dir=${program%%:*}; harness=${program##*:}
  # PROGRAM=http-stream runs that program alone.
  [ -n "${PROGRAM:-}" ] && [ "$dir" != "$PROGRAM" ] && continue
  src="$HERE/tests/jvm/$dir"
  [ "$dir" = behaviour ] && src="$OUT/behaviour-pkg"
  [ "$dir" = regex ] && src="$OUT/regex-pkg"
  deps=""; std=(); extra=(); stubs=JvmStubs,ComposeStubs,ModifierStubs,BloomUiStubs,StdStubs,TimeStubs,MathStubs
  if [ "$dir" = actor-reentrancy ]; then
    rm -rf "$OUT/actor-pkg" && cp -r "$src" "$OUT/actor-pkg" && src="$OUT/actor-pkg"
    std=(--std Concurrency); extra=("$STD/ConcurrencyExterns.kt")
  fi
  # logger: the standard library's Logger beside its externs (LoggerExterns.kt), its lines read
  # back through the runtime's sink.
  if [ "$dir" = logger ]; then
    rm -rf "$OUT/logger-pkg" && cp -r "$src" "$OUT/logger-pkg" && src="$OUT/logger-pkg"
    std=(--std Logger); extra=("$STD/LoggerExterns.kt")
  fi
  if [ "$dir" = main-actor ]; then
    rm -rf "$OUT/main-actor-pkg" && cp -r "$src" "$OUT/main-actor-pkg" && src="$OUT/main-actor-pkg"
    mkdir -p "$src/Sources/MainActor" && cp "$C/test/packages/format-app/Sources/App/MainActorLane.bloom" "$src/Sources/MainActor/"
    std=(--std Concurrency); extra=("$STD/ConcurrencyExterns.kt" "$STD/MainActor.kt")
  fi
  if [ "$dir" = regex ]; then
    std=(--std Regex); extra=("$STD/RegexExterns.kt")
  fi
  # codable: format-app's UnknownCases.bloom (copied in, so both backends run one source), with the
  # standard library's JSON and what it calls (Core, URL, Time, Localization, Logger) compiled beside
  # it: their externs, Time's and Localization's as the JVM's stand-ins (CodableStubs.kt; Android's
  # use `android.icu`), and none of the stubs of what those modules declare (StdStubs, TimeStubs).
  if [ "$dir" = codable ]; then
    rm -rf "$OUT/codable-pkg" && cp -r "$src" "$OUT/codable-pkg" && src="$OUT/codable-pkg"
    mkdir -p "$src/Sources/Codable" && cp "$C/test/packages/format-app/Sources/App/UnknownCases.bloom" "$src/Sources/Codable/"
    std=(--std JSON); extra=("$STD/Externs.kt" "$STD/CharacterKinds.kt" "$STD/EmojiOnly.kt" "$STD/EmojiTable.generated.kt" "$STD/LoggerExterns.kt")
    stubs=JvmStubs,ComposeStubs,ModifierStubs,BloomUiStubs,MathStubs,CodableStubs
  fi
  # http-stream: the standard library's HTTP (with the JSON it calls) beside its externs (HttpExterns.kt),
  # against a local server that writes its body slowly (the harness starts it).
  # Its authorizer and 401 hook run format-app's HttpAuth.bloom (copied in, test/stdlib-http-authorizer.test.ts's program).
  if [ "$dir" = http-stream ]; then
    rm -rf "$OUT/http-pkg" && cp -r "$src" "$OUT/http-pkg" && src="$OUT/http-pkg"
    cp "$C/test/packages/format-app/Sources/App/HttpAuth.bloom" "$src/Sources/Streams/"
    std=(--std HTTP); extra=("$STD/Externs.kt" "$STD/CharacterKinds.kt" "$STD/EmojiOnly.kt" "$STD/EmojiTable.generated.kt" "$STD/LoggerExterns.kt" "$STD/ConcurrencyExterns.kt" "$STD/Files.kt" "$STD/HttpExterns.kt")
    stubs=JvmStubs,ComposeStubs,ModifierStubs,BloomUiStubs,MathStubs,CodableStubs
  fi
  # websocket: the standard library's WebSocket beside its externs (WebSocketExterns.kt, over OkHttp, whose jars the harness
  # runs with), against a server that speaks RFC 6455 on the loopback (the harness starts it).
  if [ "$dir" = websocket ]; then
    std=(--std JSON,Core,URL,Time,Localization,Logger,Concurrency,WebSocket); extra=("$STD/Externs.kt" "$STD/CharacterKinds.kt" "$STD/EmojiOnly.kt" "$STD/EmojiTable.generated.kt" "$STD/LoggerExterns.kt" "$STD/ConcurrencyExterns.kt" "$STD/WebSocketExterns.kt")
    stubs=JvmStubs,ComposeStubs,ModifierStubs,BloomUiStubs,MathStubs,CodableStubs
    deps=":$(jar com.squareup.okhttp3/okhttp/4.12.0):$(jar com.squareup.okio/okio-jvm/3.6.0)"
  fi
  # dialogs: the standard library's Dialogs beside its externs (DialogsExterns.kt) and the host's
  # requests (DialogQueue.kt, what DialogHost draws), answered by the harness.
  if [ "$dir" = dialogs ]; then
    std=(--std Dialogs); extra=("$STD/DialogsExterns.kt" "$STD/DialogQueue.kt")
  fi
  "$BLOOM_NATIVE" emit --target kotlin-compose "$src" ${std[@]+"${std[@]}"} --out "$OUT/$dir/src"
  java -cp "$CP" org.jetbrains.kotlin.cli.jvm.K2JVMCompiler -no-stdlib -no-reflect -classpath "$STDLIB:$COROUTINES$deps" -d "$OUT/$dir/classes" \
    $(find "$OUT/$dir/src" -name '*.kt') "$STD/Std.kt" "$STD/Builtins.kt" "$STD/InPlace.kt" "$STD/KeyPaths.kt" "$STD/Tuples.kt" ${extra[@]+"${extra[@]}"} \
    $(eval echo "$HERE/tests/jvm/{$stubs,$harness}.kt") 2>&1 | grep -v "^warning" || true
  java -cp "$OUT/$dir/classes:$STDLIB:$COROUTINES$deps" "${harness}Kt" || status=1
  # An actor's order must not depend on the runner's load: on one CPU, an actor that started
  # before its caller's turn ended changed both traces in half the runs (core22, 2026-11-30).
  if [ "$dir" = actor-reentrancy ] && command -v taskset >/dev/null; then
    for _ in 1 2 3 4 5 6; do out=$(taskset -c 0 java -cp "$OUT/$dir/classes:$STDLIB:$COROUTINES" "${harness}Kt" 2>&1) || { echo "on one CPU: $out"; status=1; }; done
  fi
done
[ -n "${PROGRAM:-}" ] && exit $status
# The data layer (Data.bloom's runtime) against the TypeScript one, scenario by scenario.
bash "$HERE/scripts/data-conformance.sh" || status=1
# The runtime's image sources (an id through the app's resolver) against Bloom's isImageUrl.
bash "$HERE/scripts/image-sources-conformance.sh" || status=1
# An illustration's colours (blended towards the theme's roles) against the blend Illustration.bloom specifies.
bash "$HERE/scripts/illustration-blend-conformance.sh" || status=1
# The Markdown parser's blocks and spans.
bash "$HERE/scripts/markdown-conformance.sh" || status=1
# A grid's column count (ResponsiveGrid's rule).
bash "$HERE/scripts/grid-columns-conformance.sh" || status=1
# Where Browser.open sends a URL on Android: a page to the in-app browser, tel: to the dialer, sms: and mailto: to SENDTO.
bash "$HERE/scripts/url-opener-conformance.sh" || status=1
# ActivityHeatmap's grid (the DOM's weeks, levels and blank days).
bash "$HERE/scripts/activity-heatmap-conformance.sh" || status=1
# The top chrome stack's one derivation (ChromeStack.kt) against the cases the web and iOS pass: the toolbar's fill and edge, the live pinned
# row, the floating line of an "N new posts" pill (ADR 0020).
bash "$HERE/scripts/chrome-stack-conformance.sh" || status=1
# A plot's motion and scrub (plot-motion.ts's values, runtime/plot-parity.generated.json).
bash "$HERE/scripts/plot-motion-conformance.sh" || status=1
# A dialog's buttons: a closing one's action runs once the dialog has gone, after onDismissed (the web's).
bash "$HERE/scripts/dialog-actions-conformance.sh" || status=1
# A text's roll timing (content-transition.ts's reading of a view's `.animation`).
bash "$HERE/scripts/roll-timing-conformance.sh" || status=1
# The in-app screensaver's clock and input rules, and `.burnInDrift()`'s path (docs/screensaver.mdx, the web's screensaver.test.ts).
bash "$HERE/scripts/screensaver-idle-conformance.sh" || status=1
# Every player as the app leaves the front and comes back (MediaLifecycle.kt): what plays pauses, nothing plays again with its sound.
bash "$HERE/scripts/media-lifecycle-conformance.sh" || status=1
# The runtime's character kinds (isLetter, isWhitespace, … on code points) against their regexes.
bash "$HERE/scripts/character-kinds-conformance.sh" || status=1
# Whether a text is only emoji, and how many (String.onlyEmojiCount), against the corpus every platform reads.
bash "$HERE/scripts/emoji-only-conformance.sh" || status=1
# The media viewer's flight out of a thumbnail and back (gallery.ts's galleryFrame).
bash "$HERE/scripts/gallery-flight-conformance.sh" || status=1
bash "$HERE/scripts/shared-flight-conformance.sh" || status=1
# Where a scrolling tab strip scrolls to show its chosen tab (Tabs.tsx's revealTrigger).
bash "$HERE/scripts/tabs-reveal-conformance.sh" || status=1
# Where the pull-to-refresh disc comes down: below the screen's top room, never under the top toolbar.
bash "$HERE/scripts/refresh-placement-conformance.sh" || status=1
# The room a top toolbar keeps over the content: a stacked title deepens it, so the first row never rests under the title.
bash "$HERE/scripts/top-toolbar-room-conformance.sh" || status=1
# The tab pager's gestures: who a swipe over a page belongs to, when a settle ticks, the bar's plate, a tab's other addresses.
bash "$HERE/scripts/pager-gestures-conformance.sh" || status=1
# The bottom toolbar's modes (the toolbar contract §10): the mode in front, the reply composer, the pill, the foot, the inset, the crossfade.
bash "$HERE/scripts/bottom-toolbar-motion-conformance.sh" || status=1
# A video view's first frame: the poster until it, never again after it (a pause, a loop, the decoder lent elsewhere and back).
bash "$HERE/scripts/video-first-frame-conformance.sh" || status=1
# Who has the sound: the dock keeps it as a feed video autoplays into view; only a video the reader starts takes it.
bash "$HERE/scripts/media-sound-conformance.sh" || status=1
# A voice stream's buffers: PCM16 bytes, the microphone's frames at the stream's rate, the speaker's jitter buffer and a loopback through them.
bash "$HERE/scripts/pcm-stream-conformance.sh" || status=1
# BloomGO's loader (ADR 0005) against a local dev server: manifest, hashes, ETags, long poll, token.
bash "$HERE/scripts/bloomgo-loader-conformance.sh" || status=1
exit $status
