---
package: '@oxy.so/bloom-language'
bump: minor
section: Added
---

- `Sparkline(…).foreground(role)` paints the line in a colour role (or an app colour), over
  `.tint`'s tone, as SwiftUI's `.foregroundStyle` colours a chart's mark. It is the sparkline's
  own: a `.foreground` set on a view around it does not reach it.
- The DOM runtime's `Sparkline(values, options)`, Bloom's `Sparkline` without React: the same
  points and path text, filled to the floor unless `.filled(false)`, in its tone or its
  `.foreground`; `.shape`, `.label`. Its stylesheet is kept only on a page that draws one.
