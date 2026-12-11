---
package: '@oxy.so/bloom-language'
bump: minor
section: Added
---

- `DataTable` (BloomUI's `DataTable` module): Bloom's `Table` with a toolbar (a title, a summary and the screen's controls), sorting by
  a column's header (first direction, other, none; text in natural order; empty values last), a checkbox per row with one for the page,
  pagination and an empty state, in the table's own rows or the dashboard's inset ones. It is generic over its rows: a `DataColumn` gives
  a row's `DataValue` (what it sorts by and writes) or draws its own cell, at a fixed width, a share, a basis or a least width in points.
  Beside it: `DataTableSearch` (Bloom's `Search`, 153 wide), `DataTableFilter` (Bloom's `Picker` of `DataTableOption`s), `RowActions`
  (icon buttons with their tooltips and a "⋮" menu of `RowActionItem`s) and `Pagination`. One `.bloom` source draws it on the web and
  Android; the row model is plain functions with their tests.
