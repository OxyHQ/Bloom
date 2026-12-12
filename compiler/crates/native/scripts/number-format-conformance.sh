#!/usr/bin/env bash
# Android's currency formatters against the web's: node writes what the web runtime writes over Intl
# (tests/number-format/intl-currency.mjs), and the JVM harness (tests/jvm/NumberFormatConformance.kt) checks
# NumberFormatExterns.kt's against it, string for string. `android.icu` is ICU4J under Android's package name, so the
# externs compile here against ICU4J's (its `com.ibm.icu`), with the device locale the JVM's.
# Uses the Kotlin compiler and ICU4J from the Gradle cache (GRADLE_USER_HOME_DIR, else GRADLE_USER_HOME, else ~/.gradle).
set -euo pipefail
HERE=$(cd "$(dirname "$0")/.." && pwd)
# The repository root: the platform runtimes are runtime/<platform>, beside compiler/.
ROOT=$(cd "$HERE/../../.." && pwd)
C=${GRADLE_USER_HOME_DIR:-${GRADLE_USER_HOME:-$HOME/.gradle}}/caches/modules-2/files-2.1
jar() { find "$C/$1" -name "*.jar" ! -name "*sources*" | sort | tail -1; }
STDLIB=$(jar org.jetbrains.kotlin/kotlin-stdlib/2.2.10)
ICU=$(jar com.ibm.icu/icu4j)
[ -n "$ICU" ] || { echo "number-format-conformance: no ICU4J in $C (com.ibm.icu/icu4j)" >&2; exit 2; }
CP="$(jar org.jetbrains.kotlin/kotlin-compiler-embeddable/2.2.10):$STDLIB:$(jar org.jetbrains.kotlin/kotlin-script-runtime/2.2.10):$(jar org.jetbrains.kotlin/kotlin-reflect/1.6.10):$(jar org.jetbrains.kotlin/kotlin-daemon-embeddable/2.2.10):$(jar org.jetbrains.intellij.deps/trove4j):$(jar org.jetbrains.kotlinx/kotlinx-coroutines-core-jvm):$(jar org.jetbrains/annotations/13.0)"
OUT=$(mktemp -d)
trap 'rm -rf "$OUT"' EXIT
bun build "$ROOT/stdlib/Bloom/runtime.ts" --target node --format esm --outfile "$OUT/runtime.mjs" > /dev/null
node "$HERE/tests/number-format/intl-currency.mjs" "$OUT/runtime.mjs" "$OUT/web.txt"
sed 's/android\.icu\./com.ibm.icu./' "$ROOT/runtime/android/so/oxy/bloom/std/NumberFormatExterns.kt" > "$OUT/NumberFormatExterns.kt"
printf 'package so.oxy.bloom.std\ninternal fun formattingLocale(tag: String): String = tag.ifEmpty { java.util.Locale.getDefault().toLanguageTag() }\n' > "$OUT/Locale.kt"
java -cp "$CP" org.jetbrains.kotlin.cli.jvm.K2JVMCompiler -no-stdlib -no-reflect -classpath "$STDLIB:$ICU" -d "$OUT/classes" \
  "$OUT/NumberFormatExterns.kt" "$OUT/Locale.kt" "$HERE/tests/jvm/NumberFormatConformance.kt" 2>&1 | grep -v "^warning" || true
java -cp "$OUT/classes:$STDLIB:$ICU" NumberFormatConformanceKt "$OUT/web.txt"
