---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- `.onScreenFocus { }` and `.onScreenBlur { }` at the end of a view's body: the screen's focus
  effect and its cleanup, run each time the screen comes into focus and each time it loses it
  (the latest body, never a stale one). TS calls the language router's `useScreenFocus`; Kotlin
  the runtime's `ScreenFocusEffect`, which the Kotlin runtime has yet to provide. The formatter
  keeps them as written; the DOM renderer reports them.
