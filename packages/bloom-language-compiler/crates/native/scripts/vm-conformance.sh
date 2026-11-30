#!/usr/bin/env bash
# ADR 0004 D4, Bloom Updates: the Bloom VM held to lang-kotlin-1's JVM conformance programs
# (scripts/jvm-programs.sh's) and to #1153's bench screen. Each program is emitted as a patchable
# store build (`bloom-native --patchable`) and lowered to Bloom IR (`bloom ir`); its harness runs
# twice, AOT, then with the program's own IR bound over it (tests/jvm/vm/VmConformance.kt), so
# every function the IR covers runs on the VM and is held to the same TypeScript values.
# BLOOM / BLOOM_NATIVE: the binaries (default: release builds of this checkout in CARGO_TARGET_DIR).
# VM_LAZY=1: each patch loaded `lazy` (VmPatch.load), its functions linked at their first call.
# VM_BOOT=background: each patch bound pending and loaded on another thread (bootInBackground).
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
OUT=${VM_WORK:-$HOME/.cache/bloom-vm-android/conformance}
rm -rf "$OUT" && mkdir -p "$OUT"
STD="$HERE/runtime/android/so/oxy/bloom/std"
VM="$HERE/runtime/vm/so/oxy/bloom/vm"
status=0
# The behaviour program: format-app's own files, as scripts/jvm-programs.sh assembles it.
BEHAVIOUR="Observers PropertyWrappers Mutating Setters Subscripts AssociatedTypes Collections Dictionaries
  CatchPatterns Comparables LazyVars Operators Overloads OverloadsUse ProtocolExtensions Ranges Slices
  Statics StaticVars ThrowingFunctions Tuples NumberConversions"
mkdir -p "$OUT/behaviour-pkg/Sources/Behaviour"
printf 'let package = Package(\n  name: "BehaviourJvm",\n  platforms: [.android(26)],\n  targets: [.module("Behaviour")]\n)\n' > "$OUT/behaviour-pkg/Package.bloom"
for name in $BEHAVIOUR; do
  cp "$C/test/packages/format-app/Sources/App/$name.bloom" "$OUT/behaviour-pkg/Sources/Behaviour/"
done
cp "$HERE/tests/jvm/behaviour/"*.bloom "$OUT/behaviour-pkg/Sources/Behaviour/"
for program in in-place:InPlaceConformance int-bits:IntBitsConformance key-paths:KeyPathsConformance records:RecordsConformance behaviour:BehaviourConformance actor-reentrancy:ActorReentrancyConformance; do
  dir=${program%%:*}; harness=${program##*:}
  src="$HERE/tests/jvm/$dir"
  if [ "$dir" = behaviour ]; then
    src="$OUT/behaviour-pkg"
  else
    rm -rf "$OUT/$dir-pkg" && cp -r "$src" "$OUT/$dir-pkg" && src="$OUT/$dir-pkg"
  fi
  std=(); extra=()
  if [ "$dir" = actor-reentrancy ]; then
    std=(--std Concurrency); extra=("$STD/ConcurrencyExterns.kt")
  fi
  echo "== $dir"
  (cd "$src" && "$BLOOM" ir --platform android --out "$OUT/$dir/ir" 2>&1 | tail -1) || true
  "$BLOOM_NATIVE" emit --target kotlin-compose "$src" ${std[@]+"${std[@]}"} --patchable --out "$OUT/$dir/src" 2>&1 | grep 'patchable' || true
  java -cp "$CP" org.jetbrains.kotlin.cli.jvm.K2JVMCompiler -no-stdlib -no-reflect -jvm-target 17 -classpath "$STDLIB:$COROUTINES" -d "$OUT/$dir/classes" \
    $(find "$OUT/$dir/src" -name '*.kt') "$STD/Std.kt" "$STD/Builtins.kt" "$STD/InPlace.kt" "$STD/KeyPaths.kt" "$STD/Tuples.kt" "$STD/ConcurrencyExterns.kt" ${extra[@]+"${extra[@]}"} \
    $(ls "$VM"/*.kt | grep -v ViewDriver) "$HERE/tests/jvm/vm/VmConformance.kt" \
    "$HERE"/tests/jvm/{JvmStubs,ComposeStubs,ModifierStubs,BloomUiStubs,StdStubs,TimeStubs,MathStubs,$harness}.kt 2>&1 | grep -E 'error:' -A3 || true
  bindings=$(cd "$OUT/$dir/src" && find . -name BloomVmBindings.kt | sed 's#^\./##; s#\.kt$##; s#/#.#g')
  run() { java -cp "$OUT/$dir/classes:$STDLIB:$COROUTINES" "$@"; }
  if run "${harness}Kt" > "$OUT/$dir/aot.txt" 2>&1; then echo "AOT: pass"; else echo "AOT: FAIL"; tail -5 "$OUT/$dir/aot.txt"; status=1; fi
  if run VmConformanceKt "${harness}Kt" "$bindings" "$OUT/$dir/ir" > "$OUT/$dir/vm.txt" 2>&1; then
    echo "VM: pass ($(grep -m1 "^vm:" "$OUT/$dir/vm.txt"))"
  else
    echo "VM: FAIL"; tail -8 "$OUT/$dir/vm.txt"; status=1
  fi
done
exit $status
