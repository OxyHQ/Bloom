---
package: '@oxy.so/bloom-language'
bump: minor
section: Added
existing: unchanged
---

- `.mouseDrags(false)`: a mouse (or a trackpad) never drags the view; a finger and a pen still do, so a row that swipes under a
  finger keeps, for a pointer, its clicks, its text selection and its hover. It changes what `.drag` and `.onDragEnded` hear, on the
  web (Pointer Events' `pointerType`) and Android (a mouse on a Chromebook or a tablet); SwiftUI draws it as it is
  ([modifiers](docs/bloom-language-modifiers.mdx#mousedrags)).
