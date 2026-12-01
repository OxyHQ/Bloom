#!/usr/bin/env bash
# The data layer on Kotlin against the TypeScript one: every tests/data/<name>.scenario run by the
# JVM harness (tests/jvm/DataConformance.kt) over the Kotlin runtime (runtime/android/so/oxy/bloom/data
# and std/DataExterns.kt) must print its <name>.out, which test/data-conformance.test.ts holds the
# TypeScript runtime (@oxy.so/bloom-data, stdlib/Bloom/models.ts) to.
# Uses the Kotlin compiler from the native backend's Gradle cache (GRADLE_USER_HOME_DIR).
set -euo pipefail
HERE=$(cd "$(dirname "$0")/.." && pwd)
G=${GRADLE_USER_HOME_DIR:-$HOME/.local/share/bloom-lang/nativebackend/gradle-home}/caches/modules-2/files-2.1
jar() { find "$G/$1" -name "*.jar" ! -name "*sources*" | sort | tail -1; }
STDLIB=$(jar org.jetbrains.kotlin/kotlin-stdlib/2.2.10)
COROUTINES=$(jar org.jetbrains.kotlinx/kotlinx-coroutines-core-jvm)
CP="$(jar org.jetbrains.kotlin/kotlin-compiler-embeddable/2.2.10):$STDLIB:$(jar org.jetbrains.kotlin/kotlin-script-runtime/2.2.10):$(jar org.jetbrains.kotlin/kotlin-reflect/1.6.10):$(jar org.jetbrains.kotlin/kotlin-daemon-embeddable/2.2.10):$(jar org.jetbrains.intellij.deps/trove4j):$COROUTINES:$(jar org.jetbrains/annotations/13.0)"
OUT=$(mktemp -d)
trap 'rm -rf "$OUT"' EXIT
R="$HERE/runtime/android/so/oxy/bloom"
java -cp "$CP" org.jetbrains.kotlin.cli.jvm.K2JVMCompiler -no-stdlib -no-reflect -classpath "$STDLIB:$COROUTINES" -d "$OUT/classes" \
  "$R"/data/*.kt "$R"/std/{DataExterns,ConcurrencyExterns,KeyPaths,Std,Builtins,InPlace,Tuples}.kt \
  "$HERE"/tests/jvm/{JvmStubs,ComposeStubs,ModifierStubs,BloomUiStubs,StdStubs,TimeStubs,DataStubs,DataConformance}.kt 2>&1 | grep -v "^warning" || true
# sqlite-jdbc runs the SQLite persister's statements on a real file: the Gradle cache's when it has
# it, else this pinned release from Maven Central, checked against its SHA-256. No jar fails the gate.
SQLITE_VERSION=3.41.2.2
SQLITE_SHA256=0cdab410947e04b6743df99cf1543267ddd107357d6f76948d145be590fd497d
SQLITE=$(find "$G/org.xerial/sqlite-jdbc/$SQLITE_VERSION" -name "sqlite-jdbc-$SQLITE_VERSION.jar" 2>/dev/null | head -1 || true)
if [ -z "$SQLITE" ]; then
  SQLITE="$OUT/sqlite-jdbc-$SQLITE_VERSION.jar"
  curl --fail --location --silent --show-error --retry 4 --retry-all-errors -o "$SQLITE" \
    "https://repo.maven.apache.org/maven2/org/xerial/sqlite-jdbc/$SQLITE_VERSION/sqlite-jdbc-$SQLITE_VERSION.jar"
fi
echo "$SQLITE_SHA256  $SQLITE" | sha256sum --check --quiet
java -Dbloom.data.sqlite=required -cp "$OUT/classes:$STDLIB:$COROUTINES:$SQLITE" DataConformanceKt "$HERE/tests/data"
