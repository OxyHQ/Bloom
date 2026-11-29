---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- The language server finds and renames an exported item across files: references and rename of
  a `public` item, a directory module's item, or one another `.bloom` file declares reach every
  `.bloom` file of its package (or workspace) that names it, the declaration included. Before,
  rename refused an exported item and references were the file's own. On Mention, a view named in
  12 files: references 721 ms cold, rename 213 ms.
