---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Added
---

- `Regex` works on the Kotlin backend (`bloom-native --std Regex`). The runtime's `RegexExterns.kt`
  reads a pattern as JS does and translates it for `java.util.regex`: `.`, `\s`, `$`, `^` with `m`,
  `[^]`, `[]` and a literal `{`. A match's `start` counts characters, replacements read `$1`,
  `$<name>`, `$&` and `$$` as `replace` does, and a split keeps its captures. A JVM program
  (`tests/jvm/RegexConformance.kt`) holds it to the values test/regex-swift.test.ts checks.
