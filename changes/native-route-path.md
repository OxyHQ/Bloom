---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- A `Routable` case's `@path("…")` on Kotlin. Its `routeSegments` fill the template, with a
  value's literal prefix and suffix around it (`@path("@{username}/{tab}")` is `/@nate/likes`), and
  an Optional last value that is `none` leaves its segment off.
- The route table matches each case's template (and, with an Optional last value, the template
  without it). It strips a value's prefix and suffix and reads its text as the value's type. Of the
  matches, the first segment where they differ decides, ranked literal 3, enumerated 2, a value with
  a prefix or suffix 1, free 0 (`routing.ts`'s `rankOf`/`outranks`, the runtime's `routeOutranks`).
  On a tie, the first declared case wins.
- A `String` enum's value is an enumerated segment: its raw value in the path, and only a raw value
  matches it (`/@nate/followers` is `connections(list: .followers)`, `/@nate/likes` is
  `profile(tab: "likes")`). A plain `Routable` enum's table is its cases' templates too.
