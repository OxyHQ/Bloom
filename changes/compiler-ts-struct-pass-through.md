---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
---

- A TS value where a Bloom struct is expected is that struct as it is, not a copy, where the
  struct is a plain object at runtime (not a class, `@Transparent` or `Hashable`, each field that
  may hold TS's `null` `@jsNull`): a nested field the TS object leaves out (a DTO without
  `commerce`) is no longer read and no longer throws, the value keeps its identity (a memo's
  input, a post cache key), and a feed row is no longer copied on each render. Elsewhere the copy
  passes each nested part that is its struct already, reads a TS `null` in an optional field as
  `none`, and copies a recursive struct (`replies: [Reply]`) with a function of its own; the
  checker's fit of a recursive struct no longer overflows the stack.
