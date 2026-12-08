---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- `bloom lsp` serves inlay hints: a string key of the package's catalogs written in a `.bloom` file
  (`String(localized: "home.title")`, `Text("home.title")`) shows its base text beside it, every locale's text and the
  locales that miss it in its tooltip. The VS Code extension shows them, and marks in the catalogs themselves the base
  keys a locale misses, how many a catalog misses, and the keys only a locale has.
