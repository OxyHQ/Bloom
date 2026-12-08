---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- Kotlin: `.restorationKey("feed")` on `ScrollArea`, `ScrollView`, `VirtualList` and `SuggestionStack`: the scroll state is saved under that key (`rememberSaveable(key = …)`), so a keyed scroller comes back with its screen, out of a composition the stack let go of, and across a restart of the process. See [scroll restoration](../docs/web-scroll-restoration.md).
