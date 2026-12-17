---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
existing: unchanged
---

- The Swift backend writes a `toast(…)`'s options (and `toast.error(…)`'s…) in the order BloomUI's `toast` declares them, as Bloom takes
  them in any: `toast.error(m, action:, onAction:, id:)` no longer fails to compile on iOS.
