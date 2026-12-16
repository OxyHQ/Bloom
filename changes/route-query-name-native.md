---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
existing: unchanged
---

- Android and iOS read a route's query value under the name its pattern gives it (`@route("/login?screen=:startsAt")`, a file route's
  `@query("screen") let startsAt: String?`): a deep link or `push(href:)` to `/login?screen=signup` opens `login(startsAt: "signup")`.
  Kotlin's route table read `query["startsAt"]`, so the value was always none, and iOS took `?screen=:startsAt` for part of the path.
