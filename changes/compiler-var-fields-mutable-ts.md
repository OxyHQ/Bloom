---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Changed
---

- A struct's `var` field is a mutable property in the emitted TS (`tags: string[]`,
  `counts: Record<string, number>`, `mentions?: string[] | undefined`); a `let` stays `readonly`.
  A TS reader that writes the struct (a backend's document) now type-checks. Where Bloom gives a
  `var` list a list of its own (`readonly T[]`), the value is cast (`(tags as string[])`), with no
  copy; Bloom's own writes still copy.
