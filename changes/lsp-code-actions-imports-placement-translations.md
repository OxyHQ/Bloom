---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- `bloom lsp` offers code actions beyond a diagnostic's fix-it: **Add `import X`** for a name of another module
  (B0202), a B0508 `.margin` rewritten to the view's outer `.padding` when nothing after it paints or reads the box and
  no press or gesture covers the view (`.zIndex` can be removed; `.offset` and `.position` have no mechanical rewrite),
  a key added to the base catalog with its `defaultValue` (B0840) or to the locales that miss it with the base text
  (B0842), and **Extract to locales/en.json**: a string literal becomes `String(localized: "home.goToTheFirst",
  defaultValue: "…")` and its key is written into the catalog, nested as i18next writes it (the catalog is made when
  there is none). The VS Code extension shows them as quick fixes and refactors.
