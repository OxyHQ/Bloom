#!/usr/bin/env bash
# The data layer on Kotlin against the TypeScript one: every tests/data/<name>.scenario run by the
# JVM harness (tests/jvm/DataConformance.kt) over the Kotlin runtime (runtime/android/so/oxy/bloom/data
# and std/DataExterns.kt) must print its <name>.out, which test/data-conformance.test.ts holds the
# TypeScript runtime (stdlib/Bloom/data, stdlib/Bloom/models.ts) to.
# Uses the Kotlin compiler from the Gradle cache (GRADLE_USER_HOME_DIR, else GRADLE_USER_HOME, else ~/.gradle).
set -euo pipefail
HERE=$(cd "$(dirname "$0")/.." && pwd)
# The repository root: the platform runtimes are runtime/<platform>, beside compiler/.
ROOT=$(cd "$HERE/../../.." && pwd)
G=${GRADLE_USER_HOME_DIR:-${GRADLE_USER_HOME:-$HOME/.gradle}}/caches/modules-2/files-2.1
jar() { find "$G/$1" -name "*.jar" ! -name "*sources*" | sort | tail -1; }
STDLIB=$(jar org.jetbrains.kotlin/kotlin-stdlib/2.2.10)
COROUTINES=$(jar org.jetbrains.kotlinx/kotlinx-coroutines-core-jvm)
CP="$(jar org.jetbrains.kotlin/kotlin-compiler-embeddable/2.2.10):$STDLIB:$(jar org.jetbrains.kotlin/kotlin-script-runtime/2.2.10):$(jar org.jetbrains.kotlin/kotlin-reflect/1.6.10):$(jar org.jetbrains.kotlin/kotlin-daemon-embeddable/2.2.10):$(jar org.jetbrains.intellij.deps/trove4j):$COROUTINES:$(jar org.jetbrains/annotations/13.0)"
OUT=$(mktemp -d)
trap 'rm -rf "$OUT"' EXIT
R="$ROOT/runtime/android/so/oxy/bloom"
java -cp "$CP" org.jetbrains.kotlin.cli.jvm.K2JVMCompiler -no-stdlib -no-reflect -classpath "$STDLIB:$COROUTINES" -d "$OUT/classes" \
  "$R"/data/*.kt "$R"/std/{DataExterns,ConcurrencyExterns,KeyPaths,Std,Builtins,InPlace,Tuples}.kt \
  "$HERE"/tests/jvm/{JvmStubs,ComposeStubs,ModifierStubs,BloomUiStubs,StdStubs,TimeStubs,DataStubs,DataConformance}.kt 2>&1 | grep -v "^warning" || true
java -cp "$OUT/classes:$STDLIB:$COROUTINES" DataConformanceKt "$HERE/tests/data"
