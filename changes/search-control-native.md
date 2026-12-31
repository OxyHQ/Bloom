---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
existing: unchanged
---

- On Android and Apple platforms, `Search` lets readers clear a submitted filter in a floating
  toolbar and distinguishes Clear from Cancel. The action respects the app's `.onClearText`.
  The field keeps its height when the first letter makes Clear appear.
- On Android, search in a bottom toolbar preserves the latest text and selection
  when the screen publishes an earlier keystroke while the user is still typing.
- On Apple platforms, text, secure and phone fields now honor their control size, including
  the 56-point extra-large field.
