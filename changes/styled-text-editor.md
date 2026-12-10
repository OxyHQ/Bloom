---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- `TextEditor` is typed in as the words it makes (a story's text tool): `.font("28").font(.mono)` is one style as a text's is (its size
  and face, the display face and monospace kept), and `.foregroundStyle`, `.textAlign` and `.textShadow` reach the words typed, the caret
  in their ink, on the web (`--bl-tf-text`, `--bl-tf-align`, `--bl-tf-shadow`, the face's `--bl-text-face`) and on Android (the
  runtime's `TextEditor` takes `foreground`, `textAlign`, `textShadow`). `.frame(width: .fit)` makes it as wide as its longest line, up to
  its parent's width, so a plate behind it hugs the words. On Android it takes `.autocapitalize` and `.autocorrect` too.
