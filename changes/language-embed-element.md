---
package: '@oxy.so/bloom-language'
bump: patch
section: Fixed
---

- `toElement(Embed(<X a="b" />))` with no modifiers is now the element itself (its key kept), not a language root around it. A TS consumer that receives it as a `ReactNode` prop and reads `element.props` sees what TSX gave it. An embed with a modifier, or of a render function, keeps the root. Mention: LocalCheckoutPreview's `resultIllustration`.
