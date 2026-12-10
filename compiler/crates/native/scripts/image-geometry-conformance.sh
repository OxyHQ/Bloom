#!/usr/bin/env bash
# The runtime's image geometry (std/ImageGeometry.kt: `ImageManipulator`'s, no Android) compiled with its JVM harness and checked
# against the cases every platform reads (runtime/ios/Tests/BloomTests/Fixtures/image-geometry.txt).
# Uses the Kotlin compiler from the Gradle cache (GRADLE_USER_HOME_DIR, else GRADLE_USER_HOME, else ~/.gradle).
set -euo pipefail
HERE=$(cd "$(dirname "$0")/.." && pwd)
REPO=$(cd "$HERE/../../.." && pwd)
C=${GRADLE_USER_HOME_DIR:-${GRADLE_USER_HOME:-$HOME/.gradle}}/caches/modules-2/files-2.1
jar() { find "$C/$1" -name "*.jar" ! -name "*sources*" | sort | tail -1; }
STDLIB=$(jar org.jetbrains.kotlin/kotlin-stdlib/2.2.10)
CP="$(jar org.jetbrains.kotlin/kotlin-compiler-embeddable/2.2.10):$STDLIB:$(jar org.jetbrains.kotlin/kotlin-script-runtime/2.2.10):$(jar org.jetbrains.kotlin/kotlin-reflect/1.6.10):$(jar org.jetbrains.kotlin/kotlin-daemon-embeddable/2.2.10):$(jar org.jetbrains.intellij.deps/trove4j):$(jar org.jetbrains.kotlinx/kotlinx-coroutines-core-jvm):$(jar org.jetbrains/annotations/13.0)"
OUT=$(mktemp -d)
trap 'rm -rf "$OUT"' EXIT
java -cp "$CP" org.jetbrains.kotlin.cli.jvm.K2JVMCompiler -no-stdlib -no-reflect -classpath "$STDLIB" -d "$OUT" \
  "$REPO"/runtime/android/so/oxy/bloom/std/ImageGeometry.kt "$HERE"/tests/jvm/ImageGeometryConformance.kt 2>&1 | grep -v "^warning" || true
java -cp "$OUT:$STDLIB" ImageGeometryConformanceKt "$REPO"/runtime/ios/Tests/BloomTests/Fixtures/image-geometry.txt
