---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- `bloom check` fails an app's view that writes a colour instead of reading the theme in scope (B0509): a string holding a colour
  (`"#0095F6"`, `"rgb(…)"`) or `Color(red:…)` of written channels, in the app package's own files. A colour by name is allowed: an app
  colour token (`defineTokens({ color })`), an illustration's `IllustrationColor`, a shadow, and a file that says its colours are data on
  a line of its own, `// bloom:colour-data <why>`. Libraries (the theme engine, BloomUI) and dependencies are not an app's views.
