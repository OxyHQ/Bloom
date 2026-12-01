---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- An exported `String`-raw enum is also a TS value of its name, the object of its cases' raw values
  (`export const FeedCategory = { PUBLIC: "public", followers: "followers" } as const`), as the TS
  enum or const object it replaces is read (`FeedCategory.PUBLIC`). A `CaseIterable` one's
  `FeedCategory$$allCases` is now the literal tuple of its raw values (`["public", "followers"] as
  const`; declared `readonly ["public", "followers"]`), still a `readonly FeedCategory[]`.
