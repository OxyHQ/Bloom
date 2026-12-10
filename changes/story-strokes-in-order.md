---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
---

- BloomSocial's `StoryDrawingView` draws every stroke over the strokes drawn before it, whatever its brush: the strokes are cut into
  runs in their order (`storyStrokeRuns`: pens and markers, highlighters, neon), each run over the ones before it. Highlighters and
  neon were drawn in layers of their own under every pen and marker, so a stroke drawn after a brush or colour change could lie
  behind earlier ones.
