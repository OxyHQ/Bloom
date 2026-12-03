---
package: '@oxy.so/bloom-language'
bump: patch
section: Performance
---

- A pressable whose only live variants are `.when(.pressed)` on its own box (native) is drawn by
  React Native's `Pressable` from its own pressed state (`style={({ pressed }) => …}`), as an app
  writes it: no state host, interaction context or conditioned leaf around it, so it costs no
  component, hook or context read over the same pressable without the variant. A press re-renders
  the Pressable alone. Variants under `hovered` or `focused`, or that reach the text or a layer
  inside the box, keep the state host. Rendering is unchanged.
