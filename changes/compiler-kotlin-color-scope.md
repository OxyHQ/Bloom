---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- `.colorPreset(…)`, `.seed(…)` and `.colorScope(…)` draw a view in a `ColorScope` on Android, with
  a literal token or a value the app computes (the person's accent and appearance). The root view of
  the app's `App` also sets the system bars through the generated activity, so an app declares its
  theme in `.bloom` and no Kotlin has to be written or the activity rewritten. The Kotlin runtime
  has `ColorPreset` (generated from the spec) and `ColorScopeMode`.
