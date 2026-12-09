---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- The standard library's web runtime loads a locale's catalog when it is preferred (`registerCatalogSources`, `loadCatalog`): while it loads, a key shows the catalog the page started with, and the views reading the locale are drawn again once it is in. The locale preferred last is remembered (`bloom.locale`) for the next visit's first file.
