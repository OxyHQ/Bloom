#!/usr/bin/env bash
# ADR 0004, Bloom Updates: the bench's screen code ahead-of-time compiled (Kotlin backend) and
# interpreted (Bloom IR on the Bloom VM), on one JVM, with the same checksums.
#   BLOOM_NATIVE=<bloom-native> ICU4J=<icu4j.jar> PAGE=<page200.json> run.sh
set -euo pipefail
HERE=$(cd "$(dirname "$0")" && pwd)
NATIVE=$(cd "$HERE/../../.." && pwd)
OUT=$(mktemp -d)
trap 'rm -rf "$OUT"' EXIT
mkdir -p "$OUT/pkg" && cp -r "$HERE/Package.bloom" "$HERE/Sources" "$OUT/pkg/"
"$BLOOM_NATIVE" emit --target ir "$OUT/pkg" --out "$OUT/ir" 2>&1 | tail -1
"$BLOOM_NATIVE" emit --target kotlin-compose "$OUT/pkg" --std JSON,Core,Time,URL --out "$OUT/kt" 2>&1 | tail -1
STD=$NATIVE/runtime/android/so/oxy/bloom/std
mkdir -p "$OUT/shim"
for f in TimeExterns LocalizationExterns; do
  sed 's/android\.icu\./com.ibm.icu./g; s/android\.os\.Build\.VERSION\.SDK_INT/34/g' "$STD/$f.kt" > "$OUT/shim/$f.kt"
done
G=${GRADLE_USER_HOME_DIR:-$HOME/.local/share/bloom-lang/nativebackend/gradle-home}/caches/modules-2/files-2.1
jar() { find "$G/$1" -name "*.jar" ! -name "*sources*" | sort | tail -1; }
STDLIB=$(jar org.jetbrains.kotlin/kotlin-stdlib/2.2.10)
COROUTINES=$(jar org.jetbrains.kotlinx/kotlinx-coroutines-core-jvm)
CP="$(jar org.jetbrains.kotlin/kotlin-compiler-embeddable/2.2.10):$STDLIB:$(jar org.jetbrains.kotlin/kotlin-script-runtime/2.2.10):$(jar org.jetbrains.kotlin/kotlin-reflect/1.6.10):$(jar org.jetbrains.kotlin/kotlin-daemon-embeddable/2.2.10):$(jar org.jetbrains.intellij.deps/trove4j):$COROUTINES:$(jar org.jetbrains/annotations/13.0)"
java -cp "$CP" org.jetbrains.kotlin.cli.jvm.K2JVMCompiler -no-stdlib -no-reflect -classpath "$STDLIB:$COROUTINES:$ICU4J" -d "$OUT/classes" \
  $(find "$OUT/kt" -name '*.kt') "$STD"/{Std,Builtins,Externs,InPlace,KeyPaths,Tuples}.kt "$OUT"/shim/*.kt \
  "$NATIVE/runtime/vm/so/oxy/bloom/vm/BloomVM.kt" "$HERE/jvm/VMBench.kt" \
  "$NATIVE"/tests/jvm/{JvmStubs,ComposeStubs,ModifierStubs,BloomUiStubs}.kt "$NATIVE/../../bench/noreact/logic/StateStubs.kt" 2>&1 | grep -v "^warning" || true
java -cp "$OUT/classes:$STDLIB:$COROUTINES:$ICU4J" VMBenchKt "$OUT/ir/VMBench.blir" "$PAGE"
