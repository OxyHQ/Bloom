---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
---

- `async let` takes a TS call's promise (`async let rooms = roomsService.getRooms()`), awaited
  with `try await (rooms, pinned)` as JS's `Promise.all`, since a TS promise may reject. It is
  allowed in a closure, which it makes async as an `await` does (a react-query
  `queryFn: { … }`). It used to report B0215 for both, the form `Promise.all` migrates to
  (lang-mention-25's repro).
