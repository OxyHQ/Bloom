---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
---

- File routes: two `_tabs.bloom` in sibling groups of one folder (`@[username]/(tabs)/` and `@[username]/(connections)/`) are two screens. A group adds no segment, so both wrote the same `@tab("/@:username")` and the stack took a move from one to the other for a tab change: going from a profile to its followers kept the profile's tabs view, which has no tab for followers, and drew an empty screen (Mention's web). Each of them now keeps its groups in its `@tab` (`/@:username/(connections)`); a lone tabs folder keeps its bare address.
