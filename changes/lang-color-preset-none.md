---
package: '@oxy.so/bloom-language'
bump: minor
section: Changed
---

- `.colorPreset(value)` takes `undefined`: a screen with no preset keeps the theme in scope, so
  an optional preset (`ColorPreset(rawValue:)` of an API's value) is passed as it is.
