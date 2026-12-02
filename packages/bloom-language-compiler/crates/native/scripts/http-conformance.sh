#!/usr/bin/env bash
# The runtime's one HTTP client (std/BloomHttp.kt, OkHttp) compiled with its JVM harness
# (tests/jvm/HttpConformance.kt) and run against a scripted local server: the anonymous mode OxyCore's
# AuthTransport rides (no bearer, cookies, cache, retry or redirects; every status answered).
# Uses the Kotlin compiler, OkHttp and okio from the native backend's Gradle cache (GRADLE_USER_HOME_DIR).
set -euo pipefail
HERE=$(cd "$(dirname "$0")/.." && pwd)
G=${GRADLE_USER_HOME_DIR:-$HOME/.local/share/bloom-lang/nativebackend/gradle-home}/caches/modules-2/files-2.1
jar() { find "$G/$1" -name "*.jar" ! -name "*sources*" | sort -V | tail -1; }
STDLIB=$(jar org.jetbrains.kotlin/kotlin-stdlib/2.2.10)
COROUTINES=$(jar org.jetbrains.kotlinx/kotlinx-coroutines-core-jvm/1.10.2)
# OkHttp and its okio, as the emitted app resolves them (compile-goldens.sh's Gradle build fetches them first).
OKHTTP=""; OKIO=""
[ -d "$G/com.squareup.okhttp3/okhttp/4.12.0" ] && OKHTTP=$(jar com.squareup.okhttp3/okhttp/4.12.0)
[ -d "$G/com.squareup.okio/okio-jvm" ] && OKIO=$(jar com.squareup.okio/okio-jvm)
[ -n "$OKHTTP" ] && [ -n "$OKIO" ] || { echo "http-conformance: okhttp 4.12.0 / okio-jvm not in $G (run a Gradle build of an emitted app first)"; exit 1; }
CP="$(jar org.jetbrains.kotlin/kotlin-compiler-embeddable/2.2.10):$STDLIB:$(jar org.jetbrains.kotlin/kotlin-script-runtime/2.2.10):$(jar org.jetbrains.kotlin/kotlin-reflect/1.6.10):$(jar org.jetbrains.kotlin/kotlin-daemon-embeddable/2.2.10):$(jar org.jetbrains.intellij.deps/trove4j):$COROUTINES:$(jar org.jetbrains/annotations/13.0)"
LIBS="$STDLIB:$COROUTINES:$OKHTTP:$OKIO"
OUT=$(mktemp -d)
trap 'rm -rf "$OUT"' EXIT
java -cp "$CP" org.jetbrains.kotlin.cli.jvm.K2JVMCompiler -no-stdlib -no-reflect -classpath "$LIBS" -d "$OUT" \
  "$HERE"/runtime/android/so/oxy/bloom/std/BloomHttp.kt "$HERE"/tests/jvm/HttpConformance.kt 2>&1 | grep -v "^warning" || true
java -cp "$OUT:$LIBS" HttpConformanceKt
