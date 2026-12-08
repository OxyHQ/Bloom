---
package: '@oxy.so/bloom-language-codemod'
bump: minor
section: Added
---

- The codemod is pinned to the language it is released with (`bloomPin` in its package.json: the language's version and the digest of its spec) and reads the vocabulary of the language the app installs, not the one it runs from. An app on another language is refused before anything is written (`--allow-vocabulary-mismatch` overrides), instead of failing at its build with `Embed has no modifier .topToolbar()`.
- `bloom-language-codemod vocabulary <dir> [--write]` moves an app's own `.bloom` modules and TS that imports the language to the names the toolbar rename gave (`.header(` is `.topToolbar(`, `Header(` is `TopToolbar(`, `PageFooter(` is `BottomToolbar(`).
- `--files <list>` converts only the files named, and `--manifest <file>` writes what each file became (method, elements converted, why not).

### Fixed

- A platform condition on `cursor` (`web:cursor-pointer`) wrote `.when('web', v => v.cursor('pointer'))`, which the compiler rejects (a variant cannot change `.cursor()`). The cursor is drawn on the web alone, so it is written as `.cursor('pointer')`; and what a held condition cannot change is read from the spec (`variants.held.except`).
