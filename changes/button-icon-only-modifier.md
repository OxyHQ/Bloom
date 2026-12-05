---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
---

- A button over a view of the program whose body is one icon (`Button(PhoneGlyph())`, or a view of such a view) is an icon-only button on Kotlin, as when it holds the `Icon`: the glyph follows the size table (24 at `xl`), not the text one. `Button` has an explicit `.iconOnly()` for any other content (an icon in a stack), on Kotlin and the DOM, where the table also reaches the icon at any depth.
