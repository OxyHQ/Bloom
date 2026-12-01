---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Changed
---

- `bloom migrate`: a name of `@mention/shared-types` that the app's own Bloom module declares
  (`Sources/MentionTypes`) is read from it (`import MentionTypes`); the TS import keeps the rest.
