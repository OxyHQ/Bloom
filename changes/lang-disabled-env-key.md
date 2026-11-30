---
package: '@oxy.so/bloom-language'
bump: patch
section: Fixed
---

- A stack's `.disabled(state)` hands its current value to what is inside when the state changes.
  The environments under `.disabled(true)` and `.disabled(false)` were interned under one key (a
  `disabled` modifier's key is its kind alone), so the controls inside kept the first value they
  were drawn with. Found by the DOM renderer's environment bench (#1198), where the DOM path
  re-enabled the controls and the React path did not.
