---
package: '@oxy.so/bloom-language'
bump: patch
section: Fixed
---

- Android: a tab page kept but out of sight (not in front, nor beside it while a finger moves the pages) keeps its composition and state and is neither measured nor drawn; Alia's light travels only on the screen in front (each step was a frame of the window, its GPU time, for a light nobody saw).
- Android builds Mention's payments and share: `Text(…).underline()`, `Action(…).count(…)` of any number (a balance), the standard library's `ShareOutcome` the only one (the runtime's own is `ShareResult`), and a view's method called with a default left out and a trailing closure fills its own parameter (`sectionHeader(title, action:) { … }` past `heading:`).
