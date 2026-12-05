---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- An `AppLayout`'s `.sidebar(value)` takes a `Sidebar` node, a `let`-bound one included: any other
  view is B0502, its fix the view as the `Sidebar`'s content. A destination's `.sidebar(Bool)` is
  unchanged.
- A `Sidebar`'s `.bottomToolbar { collapsed in … }` is a builder of one `Bool` (each line a child), emitted
  as a function of it; `.bottomToolbar { … }` is a builder, as a `Panel`'s. On Kotlin, `AppLayout` and
  `Sidebar` stay reported as uncovered (the native host's, ADR 0004).
- (A draft named the shell's sidebar `.navigationSidebar`; that name never shipped. The shell's
  sidebar is `.sidebar`, as before.)
