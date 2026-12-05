---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- `Composer` and `ChatComposer` take the app's own parts of the bar as views, as the React composer's slots:
  `modeControl` (the mode or power control, beside the add button and inside the card the field expands into on
  focus), `leading` (an add button of the app's, in place of `onAccessory`), `trailing` (between the field and
  the action) and `emptyAction` (drawn where send would be while the draft is empty, the microphone staying
  beside it). One compiled composer draws them on Kotlin, Swift and the DOM. The microphone is its own view,
  one disc of the bar's edge.
