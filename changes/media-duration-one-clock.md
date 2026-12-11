---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Changed
---

- BloomUI's `mediaDuration` (a poster's `DurationBadge`) is the standard library's `Duration.clockText`, clamped at 0, instead of a second
  copy of the same `m:ss` / `h:mm:ss` formatting.
