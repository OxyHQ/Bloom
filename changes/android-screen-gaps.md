---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
---

- Android compiles what Mention's newer screens write, each form now a Kotlin golden that kotlinc builds: `if let _ = v` (a statement, a value, a clause); a `Dialog`'s `.buttons([{ label, color, onPress, disabled, loading, shouldCloseOnPress }])` (one under the other at its full width, the DOM's actions row); a glyph given to a method (`slot.icon(.quillPen)`); `self` in a class's `Task { }` (`this@Class`, not the coroutine's scope); a closure that gives nothing back keeps its `if` and `switch` as statements (a `Task` in one is no longer a `Job` value); `ScrollView`'s `.refreshable({ refreshing, onRefresh })`; `.accessibilityState({ checked })`; `Segmented($x) { Option… }`; `Text`'s `.italic()`; `TextField`'s `.prefix("@")`; `TextEditor`'s `.description(…)`; `.accessibilityHidden()` with no argument; `.animation(.fade, v)` (Bloom's named motions as timings, `Motion`); an app's `iconSize` token as an `Icon`'s size; another file's `defineTokens` table as a `.leading`; two files' views of one name called by their labels; `VirtualList`'s `.estimatedItemSize` and `.headerFitsContent` (nothing to do in a lazy column); a top-level `Color(light:dark:)` read in the composition; R8 told about LiveKit's `JniZeroJni`, which its AAR names and does not ship.
- The checker reports a member a `JSONValue` does not have (`value.double`: B0205, with the read it meant), which read nothing on the web and was no member on Android.
- `scripts/compile-goldens.sh` finds the repository again (and compiles the `Animation` module the goldens play), and `jvm-programs.sh` its Cargo manifest.
