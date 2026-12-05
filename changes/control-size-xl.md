---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- `.size(.xl)`: the control scale's rung above `lg` (56 dp), a token of `controlSize` (xs 24, sm 32, md 36, lg 44, xl 56; `docs/control-sizing.mdx`). A `Button` draws it on Kotlin and the DOM (56 high, the large button's type, 16 of side room, a 24 glyph); other controls read it as `lg`. Swift's metrics take it as `lg` (a button 56).
