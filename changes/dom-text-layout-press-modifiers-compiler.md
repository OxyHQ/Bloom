---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- `--renderer dom` draws `.underline`, `.strikethrough`, `.italic`, `.textShadow`, `.horizontalSpacing`,
  `.verticalSpacing`, `.position`, `.cursor`, `.pressFade`, `.inverted`, `.onDoubleTap` and `.scrollLinked`
  (B0960 before), and its `@Environment` value that is not drawn names the key it read instead of always `\.locale`.
