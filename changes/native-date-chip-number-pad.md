---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
---

- Kotlin/Compose: `DatePicker`'s chip takes a date typed on the number pad, as React Native's
  now does. Separators are inserted while typing, eight bare digits parse, and the fields follow
  the locale's order (`ui/DateChip.kt`). `scripts/date-chip-conformance.sh`, run by
  `jvm-programs.sh`, holds it to the TypeScript tests' cases.
