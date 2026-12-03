---
package: '@oxy.so/bloom-language'
bump: patch
section: Fixed
---

- An `ErrorBoundary` reads no context where its tree starts: a boundary around content that
  reads nothing (an `Embed` of a React row) no longer makes its root read the environment and the
  theme (Mention's feed rows, each in a `PostErrorBoundary`, paid two context reads a row). What
  it draws when it catches (`.fallback`) reads what it takes where it is drawn then, through
  `ControlDraw.later`, a control's way to draw a child it shows only later.
