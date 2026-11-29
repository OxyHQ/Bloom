---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- `.scrollLinked(over:scale:x:y:opacity:anchor:)` compiles, and each labelled argument is checked against its field type: `over` is a `ClosedRange<Double>` (`0...expandedHeight`), `scale`, `x` and `y` are `Double`s, `opacity` is an opacity token, and `anchor` takes `.center`. Typed object fields gain the `range` kind.
- A labelled modifier argument to a typed object is now checked against its field. Before, it went unchecked.
- An implicit member (`.center`) resolves to the token it names wherever a token set is expected.
