---
package: '@oxy.so/bloom-language'
bump: patch
section: Fixed
---

- A colour token at an opacity (`.background("primary/10")`, `.foreground("foreground/50")`) is painted on the DOM: the role's colour at that percent over nothing (`color-mix`), as Kotlin paints it with `.copy(alpha:)`. It was written as an unknown colour and painted nothing, with `bloom check` reporting no error.
