---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Compatibility
existing: unchanged
---

- With `AppLayout`, `GlassGroup` and `ViewThatFits` gone from the spec, their checks go too: B0507 (a shell holds one page),
  B0502 for an `AppLayout`'s `.sidebar`, the warnings "glasses side by side outside a GlassGroup" and "ViewThatFits measures N
  candidates", and the B0952 renames to `ChatTopToolbar`, `AiChatTopToolbar` and `AiChatMobileTopToolbar` (nodes that are gone).
  A tinted-glass group is now a toolbar or a toolbar group.
