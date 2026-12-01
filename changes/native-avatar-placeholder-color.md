---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- `Avatar(url, { name:, placeholderColor: })` on Kotlin: the app's own colour (an account's seed
  colour, a CSS colour's text: `#rgb`, `#rrggbb`, `#rrggbbaa`, `rgb()`, `rgba()`) fills the
  initials disc over the name's tint, with a white letter, as Bloom's React Native `Avatar` does.
  None or an empty string keeps the tint. It used to be reported as an avatar option Kotlin does
  not take. The colour's reading (`CssColor.kt`, shared with the host theme's) is held on the JVM
  to React Native's (`scripts/avatar-fallback-conformance.sh`).
