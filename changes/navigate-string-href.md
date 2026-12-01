---
package: '@oxy.so/bloom-language'
bump: patch
section: Fixed
---

- A called or pressed `navigate(…)` whose params all fill the route's `[segment]`s pushes the path
  itself (`navigate("/p/[id]", id: id)` pushes `/p/7`), as a TSX handler's `router.push(`/p/${id}`)`
  did, so what reads the target (a test, a hover preview, analytics) sees the same string. A query
  param, a value that needs escaping or a segment left unfilled still pushes expo-router's
  `{ pathname, params }`.
