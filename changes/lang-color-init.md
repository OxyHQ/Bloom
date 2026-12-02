---
package: '@oxy.so/bloom-language'
bump: minor
section: Added
---

- `colorHex(hex)` and `colorRGB(red, green, blue, opacity?)`: an app colour (`AppColorToken`) made
  where it is used, what a `.bloom` file's `Color(hex:)` and `Color(red:green:blue:opacity:)`
  compile to; the DOM runtime's are the CSS string. A hex that is none draws transparent.
