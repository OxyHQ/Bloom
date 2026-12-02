---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
---

- `f({ clearCachedData })` where TS takes the argument unchecked (a zustand store's
  `getState().resetViewerState(…)`) compiled silently to a closure, `() => clearCachedData`, where
  the author meant JS's object shorthand. It is now B0201, whose help writes the object
  (`{ clearCachedData: clearCachedData }`) or the closure (`{ () in clearCachedData }`).
