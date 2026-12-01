---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- `toast.success(m)`, `.error`, `.warning`, `.info` and `.loading`: Bloom's typed toasts as
  members of the prelude's `toast`, emitted as written (`toast.error(m)`), with the callable's
  named options besides. `toast(m)` and `toast(m, type: kind)` stay the callable, its options an
  object only when one is named. A migrated app keeps each file's spelling, so the mocks its tests
  make of either one see the call they expect.
- Kotlin: the runtime has Bloom's `toast` (`so.oxy.bloom.ui.toast`): the callable and its typed
  members, with `description`, `duration`, `id` and `dismissible`. A toast goes to the app's
  toaster when its host sets `BloomToaster.show`, else to the platform's own toast.
