---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Changed
---

- The Kotlin runtime's window glass draws the page under it once a frame per band (a run of glass
  surfaces sharing rows, such as a tab bar and its button) and every glass in the band blurs that
  layer, where each glass drew the page again into its own layer. It warms the GPU's programs
  before a fling needs them: the page drawn into a layer as it fills, and the feed's draw families
  (images, rounded and circular clips, gradients, strokes, text, emoji) drawn once into a small
  layer as the page first shows, both invisible. Home scrolls with fewer janky frames on Android.
