---
package: '@oxy.so/bloom-language'
bump: minor
section: Added
---

- `@oxy.so/bloom-language/router` exports `useScreenFocus(effect)`: Bloom's panel-aware
  `useFocusEffect` that runs the latest `effect` each time the screen comes into focus and its
  cleanup each time it loses it, what `.onScreenFocus`/`.onScreenBlur` compile to.
