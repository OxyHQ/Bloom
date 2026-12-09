---
package: '@oxy.so/bloom-language'
bump: patch
section: Fixed
---

- On Android a `TextEditor` with a background of its own (`.background(…)`) draws no field chrome (no rounded clip) and, outside a composer's pill, no field insets, as the DOM draws it: a composer's body text sits flush in its column instead of 12 / 8 in.
