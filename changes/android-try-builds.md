---
package: '@oxy.so/bloom-language'
bump: patch
section: Fixed
---

- Android: a top toolbar's trailing controls never run past their room. They are measured from the trailing edge, so the controls at the edge keep their size and one before them that grows (Ask Alia reading a suggestion) takes at most the room left, never drawing over the title or the leading controls.
- Android: a `BottomSheet` a helper function builds and a `.sheet` presents (`{ accountSheet(…) }`, Oxy's sign-in) draws its content; it was drawn empty, a sheet with only its handle.
- Android: `bloom build android` and `bloom run android` build an app that is not debuggable (`-PbloomDebuggable=false`), so it runs at the speed it ships at; `bloom dev android` keeps it debuggable.
- Kotlin: `max(0, seconds)` of a `Double` widens its `Int` arguments (Kotlin's `maxOf` takes no `Long` beside a `Double`); the `history` and `toolsFill` glyphs.
