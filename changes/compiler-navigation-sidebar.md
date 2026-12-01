---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- `.navigationSidebar(value)` takes a `Sidebar` node: any other view is B0502, its fix the view as
  the `Sidebar`'s content. A `Sidebar`'s `.footer { collapsed in … }` is a builder of one `Bool`
  (each line a child), emitted as a function of it; `.footer { … }` is a builder, as a `Panel`'s.
  On Kotlin, `AppLayout` and `Sidebar` stay reported as uncovered (the native host's, ADR 0004).
