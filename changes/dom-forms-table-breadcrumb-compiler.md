---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- A web build lowers `Field`, `Label`, `Picker`, `RadioGroup`, `Table` and its parts, `Breadcrumb`, `BreadcrumbItem` and
  `Fill` to the DOM runtime's nodes (and `.error`, `.multiple`, `.width`, `.share`, `.minWidth`, `.sort`, `.collapses`,
  `.separatorView`) instead of refusing them (B0960). A breadcrumb item's `.link` is its own anchor, and `.link` on a
  `ListItem` wraps the row in one.
