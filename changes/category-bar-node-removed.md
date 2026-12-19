---
package: '@oxy.so/bloom-language'
bump: minor
section: Compatibility
existing: unchanged
---

- The spec's `CategoryBar` node is gone: no renderer drew it (the DOM stopped at B0960, Compose and SwiftUI had none). It is BloomUI's
  now, `import CategoryBar`, drawn on every platform.
