---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
---

- DOM: an `@Observable` model held in a `@State` is observed right after its member, so a view method the body draws (`func status() -> View` reading `model.loading`) reads it through the observation and what it drew follows the model. Mention's Clips stayed on its skeleton after its first page had landed.
- `bloom dev web` resolves an import of a file that has only platform alternatives (`app/_layout.web.bloom` and `_layout.native.bloom`) to its web file.
- A missing catalog key (B0840, B0841, B0843) names the folder the catalogs are read from (`locales/` or `Resources/Localizable/`).
