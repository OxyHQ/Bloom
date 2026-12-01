---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- Kotlin: `.position(…)`, a view pinned to its parent's edges and out of its flow, as React Native
  lays out an absolute view. Its edges are written as a record (`.position({ top: .none, leading:
  .none })`, Mention's PostItem elbow) or as labels (`.position(right: .lg, top: insets.top + 8)`),
  each a space token (`-sm` past the edge), a number, or points computed at render. `VStack`,
  `HStack` and `ZStack` lay it out over their box: pinned to both sides of an axis it is as long as
  the room between them; to neither, it sits where the stack puts its first child. It is drawn in
  the order written. The emitter used to write an unknown `bloomPosition` call that did not compile.
