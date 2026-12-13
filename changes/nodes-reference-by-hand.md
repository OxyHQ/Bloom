---
package: '@oxy.so/bloom-language'
bump: patch
section: Documented
---

- The nodes reference no longer claims a generator (it went with the TypeScript package, #1731): it is written by hand beside the
  spec, and `doc-links.test.cjs` holds a heading for every node. The 416 "Imported from `@oxy.so/bloom-language/<family>`" lines and
  the index's import column are gone: a node is part of the language and a `.bloom` file writes it with no import.
