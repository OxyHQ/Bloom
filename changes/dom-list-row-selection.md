---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
existing: unchanged
---

- The web compiles a list row's `.checkable(_:)` and `.selectionLabel(_:)`: the DOM runtime drew them (#2205) but the DOM emitter
  did not lower them, so an app that wrote them failed `bloom check --platform web` with B0960 ("the DOM renderer does not draw
  `.selectionLabel` yet"). A test now holds every modifier the runtime declares its own to one the emitter lowers.
