#!/usr/bin/env bash
# The TypeScript backend's runtime tests, on the Kotlin backend: each program of tests/jvm/<name>
# (format-app's InPlace.bloom and IntBits.bloom, the key_paths fixture) is emitted, compiled with the runtime's std files it
# calls (Std.kt, Builtins.kt, InPlace.kt) and the JVM stubs, and run by its harness
# (tests/jvm/<Name>Conformance.kt) against the TypeScript test's values.
# BLOOM_NATIVE: the bloom-native binary (default: built from this checkout, in CARGO_TARGET_DIR).
# Uses the Kotlin compiler from the native backend's Gradle cache (GRADLE_USER_HOME_DIR).
set -euo pipefail
HERE=$(cd "$(dirname "$0")/.." && pwd)
C=$(cd "$HERE/../.." && pwd)
if [ -z "${BLOOM_NATIVE:-}" ]; then
  cargo build -q --manifest-path "$C/Cargo.toml" -p bloom_native
  BLOOM_NATIVE="${CARGO_TARGET_DIR:-$C/target}/debug/bloom-native"
fi
G=${GRADLE_USER_HOME_DIR:-$HOME/.local/share/bloom-lang/nativebackend/gradle-home}/caches/modules-2/files-2.1
jar() { find "$G/$1" -name "*.jar" ! -name "*sources*" | sort | tail -1; }
STDLIB=$(jar org.jetbrains.kotlin/kotlin-stdlib/2.2.10)
COROUTINES=$(jar org.jetbrains.kotlinx/kotlinx-coroutines-core-jvm)
CP="$(jar org.jetbrains.kotlin/kotlin-compiler-embeddable/2.2.10):$STDLIB:$(jar org.jetbrains.kotlin/kotlin-script-runtime/2.2.10):$(jar org.jetbrains.kotlin/kotlin-reflect/1.6.10):$(jar org.jetbrains.kotlin/kotlin-daemon-embeddable/2.2.10):$(jar org.jetbrains.intellij.deps/trove4j):$COROUTINES:$(jar org.jetbrains/annotations/13.0)"
OUT=$(mktemp -d)
trap 'rm -rf "$OUT"' EXIT
STD="$HERE/runtime/android/so/oxy/bloom/std"
status=0
for program in in-place:InPlaceConformance int-bits:IntBitsConformance key-paths:KeyPathsConformance records:RecordsConformance; do
  dir=${program%%:*}; harness=${program##*:}
  "$BLOOM_NATIVE" emit --target kotlin-compose "$HERE/tests/jvm/$dir" --out "$OUT/$dir/src"
  java -cp "$CP" org.jetbrains.kotlin.cli.jvm.K2JVMCompiler -no-stdlib -no-reflect -classpath "$STDLIB:$COROUTINES" -d "$OUT/$dir/classes" \
    $(find "$OUT/$dir/src" -name '*.kt') "$STD/Std.kt" "$STD/Builtins.kt" "$STD/InPlace.kt" "$STD/KeyPaths.kt" "$STD/Tuples.kt" \
    "$HERE"/tests/jvm/{JvmStubs,ComposeStubs,ModifierStubs,BloomUiStubs,StdStubs,$harness}.kt 2>&1 | grep -v "^warning" || true
  java -cp "$OUT/$dir/classes:$STDLIB:$COROUTINES" "${harness}Kt" || status=1
done
exit $status
