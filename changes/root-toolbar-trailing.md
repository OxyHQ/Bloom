---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
existing: unchanged
opt-in: '`.rootToolbarTrailing { … }`'
---

- `.rootToolbarTrailing { view }`: what ends the top toolbar of every screen drawn inside, after the screen's own actions, root and pushed alike
  (an app's notification bell on every page and in the conversation), the counterpart of `.rootToolbarLeading`. A sheet's, a dialog's, a
  section's and a media's toolbar draw none; `none` on a screen takes it away there. The DOM and Android draw it; iOS accepts it.
