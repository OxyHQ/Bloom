#!/usr/bin/env bash
# ADR 0004 D4, Bloom Updates: #1153's VM bench on the production Bloom VM (runtime/vm), on the JVM.
# crates/ir/tests/fixtures/VMBench is compiled twice: as Bloom IR (`bloom ir`, the patch) and as a
# patchable store build (`bloom-native emit --patchable`: entry guards and the VM's bindings), then
# run by tests/jvm/vm/VMBench.kt: AOT, the VM, and the AOT entry with the patch bound.
#   scripts/vm-bench.sh [rounds]
# BLOOM / BLOOM_NATIVE: the binaries (default: release builds of this checkout in CARGO_TARGET_DIR).
# Temporary files go under ~/.cache (VM_WORK), not /tmp.
set -euo pipefail
HERE=$(cd "$(dirname "$0")/.." && pwd)
C=$(cd "$HERE/../.." && pwd)
T=${CARGO_TARGET_DIR:-$C/target}
if [ -z "${BLOOM_NATIVE:-}" ] || [ -z "${BLOOM:-}" ]; then
  cargo build -q --release --manifest-path "$C/Cargo.toml" -p bloom_native -p bloomc
  BLOOM_NATIVE=${BLOOM_NATIVE:-$T/release/bloom-native}
  BLOOM=${BLOOM:-$T/release/bloom}
fi
G=${GRADLE_USER_HOME_DIR:-$HOME/.local/share/bloom-lang/nativebackend/gradle-home}/caches/modules-2/files-2.1
jar() { find "$G/$1" -name "*.jar" ! -name "*sources*" | sort | tail -1; }
STDLIB=$(jar org.jetbrains.kotlin/kotlin-stdlib/2.2.10)
COROUTINES=$(jar org.jetbrains.kotlinx/kotlinx-coroutines-core-jvm)
CP="$(jar org.jetbrains.kotlin/kotlin-compiler-embeddable/2.2.10):$STDLIB:$(jar org.jetbrains.kotlin/kotlin-script-runtime/2.2.10):$(jar org.jetbrains.kotlin/kotlin-reflect/1.6.10):$(jar org.jetbrains.kotlin/kotlin-daemon-embeddable/2.2.10):$(jar org.jetbrains.intellij.deps/trove4j):$COROUTINES:$(jar org.jetbrains/annotations/13.0)"
# ICU4J stands in for android.icu on the JVM (the standard library's Time and Localization externs).
ICU4J=${ICU4J:-$(find "$HOME/.gradle/caches/modules-2/files-2.1/com.ibm.icu" "$G/com.ibm.icu" -name 'icu4j-*.jar' ! -name '*sources*' 2>/dev/null | sort | tail -1 || true)}
[ -n "$ICU4J" ] || { echo "vm-bench: no ICU4J jar (set ICU4J)" >&2; exit 1; }
WORK=${VM_WORK:-$HOME/.cache/bloom-vm-android/bench}
rm -rf "$WORK" && mkdir -p "$WORK"
cp -r "$C/crates/ir/tests/fixtures/VMBench" "$WORK/pkg"
cp -r "$HERE/tests/jvm/vm/micro" "$WORK/micro"
for pkg in pkg micro; do
  (cd "$WORK/$pkg" && "$BLOOM" ir --platform android --out "$WORK/ir" 2>&1 | tail -1)
done
"$BLOOM_NATIVE" emit --target kotlin-compose "$WORK/pkg" --std JSON,Core,Time,URL --patchable --out "$WORK/kt" 2>&1 | grep -v '^bloom-native: emitted'
"$BLOOM_NATIVE" emit --target kotlin-compose "$WORK/micro" --patchable --out "$WORK/kt-micro" 2>&1 | grep -v '^bloom-native: emitted'
node "$HERE/tests/jvm/vm/page.mjs" "$WORK/page200.json"
STD=$HERE/runtime/android/so/oxy/bloom/std
mkdir -p "$WORK/shim"
for f in TimeExterns LocalizationExterns; do
  sed 's/android\.icu\./com.ibm.icu./g; s/android\.os\.Build\.VERSION\.SDK_INT/34/g' "$STD/$f.kt" > "$WORK/shim/$f.kt"
done
java -cp "$CP" org.jetbrains.kotlin.cli.jvm.K2JVMCompiler -no-stdlib -no-reflect -jvm-target 17 -classpath "$STDLIB:$COROUTINES:$ICU4J" -d "$WORK/classes" \
  $(find "$WORK/kt" "$WORK/kt-micro" -name "*.kt") "$STD"/{Std,Builtins,Externs,InPlace,KeyPaths,Tuples,ConcurrencyExterns}.kt "$WORK"/shim/*.kt \
  "$HERE"/runtime/vm/so/oxy/bloom/vm/*.kt "$HERE/tests/jvm/vm/VMBench.kt" \
  "$HERE"/tests/jvm/{JvmStubs,ComposeStubs,ModifierStubs,BloomUiStubs}.kt "$HERE/tests/jvm/vm/StateStubs.kt" 2>&1 | grep -E '^(error|.*: error)' -A3 || true
java -cp "$WORK/classes:$STDLIB:$COROUTINES:$ICU4J" VMBenchKt "$WORK/ir" "$WORK/page200.json" "${1:-3}"
