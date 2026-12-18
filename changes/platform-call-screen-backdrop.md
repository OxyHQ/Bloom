---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
existing: unchanged
opt-in: 'CallScreen(backdrop:)'
---

- BloomUI's `CallScreen` takes a `backdrop`, the original call screen's: a decorative layer over the stage's paint, behind the caller
  and the controls, filling the stage, taking no touch and out of the accessibility tree, so an `AmbientField` driven by the call's
  levels shows behind the call (`CallScreen(…, backdrop: AmbientField({ input: stream.inputLevel, output: stream.outputLevel }))`).
