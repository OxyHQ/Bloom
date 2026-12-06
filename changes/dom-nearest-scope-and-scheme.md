---
package: '@oxy.so/bloom-language'
bump: patch
section: Fixed
---

- DOM: a colour scope inside another is drawn in the nearest one. The paints a scope bakes for what it holds (`:where([scope] .bl-surface)`, `[scope] .bl-button…`) were rules of
  equal specificity in every scope, so the one injected last won, not the nearest; they are written inside `@scope (root)` (proximity ranks the nearest root first when
  specificity ties; a browser without `@scope` keeps the old rules).
- DOM: a scheme set with `.colorScope(.dark)` or `.light` switches the material's optics (the surface filter, the edge light and glow), which cannot be a `light-dark()`: the page
  sets them for each `data-bloom-scheme`, a scope no longer re-declares them under the page's, and the dark forms of a scope's rules match a scope that is the page itself.
