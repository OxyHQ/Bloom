---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
existing: unchanged
opt-in: '`FileDrop(onDrop:onTargetChange:)`'
---

- `FileDrop(onDrop:, onTargetChange: { over in … })`: told `true` while files are dragged over the content and `false` once they leave
  it or are dropped, only when that changes (SwiftUI's `isTargeted`), so a composer draws its "drop here" state. The web counts the
  drag's enters and leaves through the content's children and ignores a drag of anything but files; Android and iOS have nothing
  dragged over a view and never tell it.
