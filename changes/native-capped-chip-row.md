---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- `CappedChipRow { … }.lines(n)` on Kotlin, drawn as Bloom's React Native `CappedChipRow` (a
  profile's link pills). The pills wrap `.spacing` (8) apart and are held to `.lines` (2) lines.
  Pills that do not fit give way to a "+N" pill, kept on the last line, which shows every pill when
  pressed. The line fitting is held on the JVM to `src/chip/wrap-layout.ts`
  (`scripts/chip-wrap-conformance.sh`).
