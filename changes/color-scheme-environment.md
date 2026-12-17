---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
existing: unchanged
opt-in: '@Environment(\.colorScheme)'
---

- `@Environment(\.colorScheme)` (SwiftUI's): the scheme a view is drawn in, a `ColorScopeMode`: the nearest `.colorScope(…)` that
  names one (an app's root gives `Appearance`'s choice there; `.colorScope(nil)` keeps the scheme above), else the system's, followed
  as either changes. The web reads the runtime's `$colorScheme()` (a `.colorScope` now gives its scheme to what is inside it, else
  `prefers-color-scheme`), Android `Environment.colorScheme` (the scheme the palette is drawn in), iOS BloomUI's `\.bloomColorScheme`
  (SwiftUI's own `\.colorScheme`, which a scope sets). A view that draws its own colours (a map's light or dark style) picks them by it.
