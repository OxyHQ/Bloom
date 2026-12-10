---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- Android draws `Table` (`TableHeader`, `TableColumn`, `TableBody`, `TableRow`, `TableCell`), `Breadcrumb` and
  `BreadcrumbItem`, and `Picker` (`Table.kt`, `Breadcrumb.kt`, `Picker.kt`) as the DOM does, instead of stopping at an
  uncovered node. A table's columns are one set of tracks every row lays its cells on (a fixed `.width`, `.width(.fit)` its
  widest cell, else its `.share` of what is left at least its `.minWidth`), `.alignment` reaches a column's cells,
  `.sort(direction) { … }` makes its header a sort button with the chevron, `.emptyState` fills a 160 band, `.selected`
  and a row's press take the muted fill, `Table(…).minWidth` scrolls it sideways; the header's hairlines and fill, the
  `md`/`sm` insets and type are the DOM's. A breadcrumb leads each item with the 12 chevron (or `.separatorView`), opens
  `.link` with the app's opener, runs `.onPress` in its place, takes `.active`, `.disabled`, `.icon`, `.prefix` and
  `.size`, scrolls a long trail sideways, and with `.collapses()` folds its earliest ancestors into a `…` menu. A picker is
  the select family's pill and list (`SettingsSelect`, which gains a placeholder, disabled choices and `presented`), with
  `.placeholder`, `.size`, `.presented`, `.disabled`, `.label` and a disabled `Option`.
