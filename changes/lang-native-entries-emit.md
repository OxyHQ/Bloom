---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Changed
---

- A `.bloom` module imports each language value from the entry that exports it (`toElement`,
  `view`, `VStack` from `@oxy.so/bloom-language/core`, `Command` from `/command`), never the root,
  which re-exports every family: on native, where nothing is tree-shaken, a view no longer
  carries the chrome families it never draws. A written `import { … } from
  "@oxy.so/bloom-language"` is emitted the same way; its types stay the root's (erased).
- The TS reader resolves a package's `exports` subpath by its conditions in order, the first whose
  file is there (a repository package's `types` may be unbuilt, its source is there).
- The string helpers (`characterCount`, `KeyedMap`, …) come from `@oxy.so/bloom-language/text` in
  every file, and the standard library's `text.ts` re-exports it: an app carries one copy of the
  break table, where a package carried the standard library's beside the language's.
