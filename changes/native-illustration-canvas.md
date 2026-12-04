---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- `IllustrationView(art, size:)` draws on Kotlin: the runtime's Compose Canvas paints the
  illustration tree (paths parsed once per illustration, non-zero fills, round-joined strokes,
  user-space linear gradients, group transforms and clips as the union of their outlines), fitted
  and centred in its square and hidden from accessibility. Colours with a role blend towards the
  theme's `primaryLight` (`surface`), `vivid` (else `tint`) and `secondary`, the host's when it hands
  them over, else the palette's, rounded as on TS. A generated illustration (`bloom gen
  illustrations`) is one source for React Native and Compose.
