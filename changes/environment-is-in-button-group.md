---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- `@Environment(\.isInButtonGroup)`: whether a view is drawn inside a `ButtonGroup` (one capsule, each button its segment), so a button of the app's own drops the fill or glass the group already paints. The group sets it on every target: on the DOM the compiler provides it around the group's content, on Kotlin `ButtonGroup`'s `LocalButtonGroup` is `Environment.isInButtonGroup`; SwiftUI has the key and reads `false` until it draws a group.
