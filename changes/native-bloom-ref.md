---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- The Kotlin runtime holds a view's handle: `BloomRef<H>` is the `ViewRef` a parent remembers,
  whose `current` (not snapshot state, as React's `ref.current`) the child view sets while it is
  composed through `BindHandle(ref, handle)` and clears when it leaves. The compiler's Kotlin emit
  for `ViewRef`, `.ref(r)` and `@Forwarded` builds on it.
