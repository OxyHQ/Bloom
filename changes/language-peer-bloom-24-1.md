---
package: '@oxy.so/bloom-language'
bump: minor
section: Compatibility
---

- The peer on `@oxy.so/bloom` is `>=24.1.0`, where it said `>=23.9.1`. Since 2.10.0 the shell's
  bottom bar calls Bloom 24.1.0's `useTabPagerActions().prepareDestination` and
  `AppDestination.prepare`, and reads its newer `BottomBarProps`. At run time it arms nothing
  on an older Bloom, but a typecheck that reads the language's source against Bloom 24.0.0
  reported three errors (TS2339 twice, TS2322).
