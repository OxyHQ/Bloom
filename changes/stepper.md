---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
existing: unchanged
---

- BloomUI's `Stepper` (`import Stepper`), ported from the kit's in `.bloom` on Bloom's Button, so the web, Android and iOS draw one
  source: `Stepper(value: $n, minValue:maxValue:step:size:style:valueFormat:label:onRemove:)`, round − and + outline Buttons (32 and
  8 apart `sm`, 36 and 12 `md`) round a tabular value that keeps its width, disabled at their bounds, or a bordered capsule
  (`style: .outline`); the value is the one keyboard stop (the arrows step it, a screen reader's Increase and Decrease adjust it), a
  press that changes it ticks the selection haptic, and with `onRemove` the − at the floor is a Remove button. `StepperRow`: the
  stepper labelled by a title over a description, 16 above and below, with an optional hairline.
