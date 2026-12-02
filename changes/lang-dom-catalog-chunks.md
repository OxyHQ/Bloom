---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Performance
---

- `bloom build web --renderer dom` no longer inlines every catalog into the page. Each locale is
  its own chunk (`catalogs/<locale>.ts`) holding only the keys the page's modules look up (every
  key when one is looked up by a value). The page loads the reader's locale, its language and
  English before it draws (`loadCatalogs`), and another locale when `Locale.prefer` names it. With
  Mention's catalogs, the page's entry is 35.5 KiB instead of 2.87 MB.
- The standard library's `registerCatalog` draws the views reading the locale again, so a
  catalog that arrives after they are drawn shows.
