---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- `public import { X, Y as Z } from "./M"` re-exports those names (TS's `export { X, Y as Z } from
  "./M"`, in the module and its `.d.bloom.ts`; a Bloom type as `type X`), and
  `public import { default } from "./M"` a TS module's default, so a platform shim is
  `#if os(web) public import { default } from "./Feed.web" #else … "./Feed.native" #endif`. A
  `.bloom` importer of the file, and another module's `import Api`, sees the names with their
  types; Kotlin reads the source declaration (no wrapper); `bloom fmt` and the tree-sitter grammar
  read it. A plain `import` is the file's own: an importer that named a name the file only
  imported (which TS never exported) is now B0603. TS's `export { … } from` is B0106 with
  `public import` as its help and fix.
