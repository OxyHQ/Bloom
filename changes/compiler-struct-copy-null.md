---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
---

- A TS value fit to a Bloom struct carries a TS `null` in an optional field as `none`
  (`fan.name ?? undefined`), not as `null`, which a `String?` never is; a `@jsNull` field keeps it.
