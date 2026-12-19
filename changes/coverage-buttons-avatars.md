---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
existing: unchanged
---

- `Avatar(…).live()` is drawn on Android and iOS, as on the web: a ring in the error colour inside the disc's edge (2 wide, 1 on a
  disc of 16 or less), cut to its silhouette, and past 16 across the LIVE pill on the disc's foot, hanging 5 below it (its word 10 at
  600, 7 on a disc of 32 or less, in the error colour's ink); `.liveBadge(false)` keeps the ring alone. The word is Bloom's own,
  `String.common(.live)` (`bloom.live`, in every language Bloom ships). Before, Compose dropped both modifiers and SwiftUI's returned
  itself.
- `Button(…).underline()` draws the line under its texts on Android (the label's own, and every `Text` of a view's button through
  `LocalUnderline`) and iOS (`bloomUnderline`, which `Text` reads), as the DOM's `text-decoration` on the button does.
- `TextEditor(…).size(…)` on Android is the field's rung, the room beside its text as the DOM's `.bl-tf-<size>`: 8, 10, 12 and 14 from
  `xs` to `lg` (`md`, the default, keeps its 12).
