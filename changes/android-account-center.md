---
package: '@oxy.so/bloom-language'
bump: patch
section: Fixed
---

- Android has the glyphs Oxy's account center draws (`star`, `mail`, `key2`, `deleteBin`, `errorWarning`… 31 of Bloom's set).
- A `TextEditor`'s `.invalid`, `.autoFocus` and `.maxLength`, and a `Text`'s `.selectable()`, on Android.
- A member named `field` read in a getter is the member (`this.field`), not Kotlin's backing field.
