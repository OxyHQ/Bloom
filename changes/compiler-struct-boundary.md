---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Changed
---

- A Bloom struct passed where a TS module's own struct type is taken (`scheduledDate(post)`, with
  a shared types package's `Post`) is no longer B0201 when it has each field TS requires but one
  of a type Bloom reads as another (a TS enum, a tuple): it is emitted `(post satisfies Post)` and
  TypeScript checks it (`bloom check --tsc` reports tsc's error at the `.bloom` span). The same
  holds for a TS value fit to a Bloom struct: its copy is emitted `satisfies` the struct. A
  required field that is missing stays B0201, which now names it (`it has no \`id\``).
