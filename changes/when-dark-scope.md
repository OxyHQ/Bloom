---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
---

- On the DOM, `.when(.dark)` holds where the scheme in scope is dark, as `color-scheme` cascades: a view with a scheme of its own (`.colorScope`) is an
  `@scope` that stops at the next one, so a light-scoped view in a dark app (or a dark one in a light app) draws its own; the page's forced mode, else
  the system's, holds only where no view says otherwise. Android already read the scope's `LocalDark`.
