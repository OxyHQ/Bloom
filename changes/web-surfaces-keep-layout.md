---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
---

- On the web `SnapshotView`, `Filtered`, `Placed` and `FileDrop` decorate their content's own element (its recording, its filter, its
  transform, its drop listeners) instead of wrapping it: a wrapper took the content out of its parent's layout, so a full-size view
  inside one (a story editor's column) shrank to its content and the editor's card to nothing.
