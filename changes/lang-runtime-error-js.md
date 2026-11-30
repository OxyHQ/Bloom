---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Changed
---

- The standard library's `RuntimeError(message:)`, and so `fatal(_:)`, throws a JS `Error` named
  `RuntimeError` on TS (`instanceof Error`, its `message` and a stack trace), where it threw a
  plain `{ message }` object. TS code that catches what Bloom throws (a react-query `onError`,
  `normalizeApiError(e).message`) reads it as one: `throw new Error("…")` migrates to
  `throw RuntimeError(message: "…")`. Bloom reads it as before: its `message`, `==`, and
  `error.localizedDescription`.
- A type declared `Error` (`struct AppError: Error`, Swift's) is an `Error`: `fail(AppError(…))`
  and a parameter of type `Error` take it, where they reported B0201. `RuntimeError` is declared
  so.
