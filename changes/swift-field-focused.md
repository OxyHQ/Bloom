---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
---

- iOS: a field's `.focused($on)` (TextField, TextEditor, Search) is its text input's focus, the field's own `focused(_:)`, as on Android; on any other view `.focused($on)` is the view's focus, BloomUI's new `bloomFocused(_:)`, which iOS lacked. A settings text field stopped Gemies' iOS build.
