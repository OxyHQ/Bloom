---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- Swift's `static var` is the module's `T$$x`, a JS module `let`:
  - `Counter.count = v` and `+=` write it.
  - In a static member, a bare `count` is `Self.count`.
  - In a type's own body, `Self.count` and `Self(…)` name the type.
  - A list, dictionary or set in one is copied on write.
- Current limit: only the declaring file writes a `static var`. Another file reads its current value, and its write is B0403. A module holds no shared mutable state, and lifting the limit later breaks nothing.
- A module-level `var` (a `static var` or a `private var`) is never owned by copy-on-write: another file reads it through its import, so a write in place would show through there.
- A `static let` assigned is B0403, where it used to be accepted silently.
