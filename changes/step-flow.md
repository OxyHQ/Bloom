---
package: '@oxy.so/bloom-language'
bump: minor
section: Added
---

- BloomUI's `StepFlow`: the pieces of a short flow of steps (a first run, an onboarding, a setup). `StepProgress(count:current:label:)` draws one segment per step, the steps done and the current one full, read as one progress bar; `stepArrival(forward:)` with `STEP_ARRIVAL_FADE` is the shared x axis on Bloom's `enter` motion (a step slides in from the side the person is going as it fades in; nothing under reduced motion). Mention's welcome is its first user.
