---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Changed
---

- `bloom migrate`: `@oxy.so/core/logger` is written as the standard library's `Logger`, with no TS
  import: `createLogger("Feed")` is `Logger(subsystem: "<package>", category: "Feed")`, the shared
  `logger` the file's own, and `log.warn("m", error, field: f)` is
  `log.warning("m: \(String(error)) field=\(String(f))")`. A file that hands the logger on keeps it.
