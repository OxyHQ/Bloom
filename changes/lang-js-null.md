---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- `@jsNull`, beside `@jsOptions`: a TS contract of `T | null` keeps its `null`. On an exported
  function (`@jsNull public func nextRun() -> Date?`) each `none` it returns is `null`, declared
  `Date | null`; on a struct field (`@jsNull let startsAt: Date?`) a `none` is written `null`,
  declared `startsAt: Date | null`. In Bloom the type stays `T?`; native backends ignore it.
