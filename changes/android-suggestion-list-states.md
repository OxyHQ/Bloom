---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- Android's `SuggestionList` takes the DOM's options: with no rows it says "Searching…" while `loading` and "No results" once done
  with `showEmpty` (`loadingLabel` and `emptyLabel` in the app's words), caps its height at `maxHeight` (232 by default), is named by
  `label`, and draws a mention's `avatar` (a URL or an Oxy file id) in its mark instead of the initial; `onActiveIndexChange` is taken
  (a touch list has no arrows to report). A `ChatComposer`'s suggestions carry their avatars too.
