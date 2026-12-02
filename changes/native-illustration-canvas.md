---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Added
---

- On Kotlin, `IllustrationView(art, size:)` draws: the std's `illustrationCanvas` is a Compose
  Canvas that fits the art as `xMidYMid meet`, applies a group's transform then its clip, paints
  linear gradients in the path's own space and mixes each role toward the theme's surface, vivid
  and secondary colours, as the React Native canvas does. It is hidden from accessibility.
