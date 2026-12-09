---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Performance
---

- A web build serves the faces an app packs (`App(fonts:)`, TrueType or OpenType) as WOFF2, encoded once with bun's Brotli into `.bloom/cache/fonts/` (the tables as they are; a collection is served as it is). Gemies' faces went from 1.39 MB to 541 KB, its Inter from 880 KB to 367 KB. The dev server serves them as they are.
