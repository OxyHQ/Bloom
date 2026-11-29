---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
---

- `catch let e as ParseError`, where `ParseError` is a Bloom enum, runs only for one of its values
  (tested by its cases). Before, it caught every error, so a JS error or another enum's value
  reached it typed as a `ParseError`, and the catches after it never ran.
