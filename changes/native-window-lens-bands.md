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
  layer as the page first shows, both invisible. On the Pixel 8a, Home's fling jank on a cold
  install is level with the island feed's (0.91% and 0.98% against 0.65% to 1.06%).
