---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
existing: unchanged
opt-in: '`TableColumn(…).hiddenBelow(w)`, `DataColumn(hiddenBelow:)`'
---

- `TableColumn(…).hiddenBelow(w)` and BloomUI's `DataColumn(hiddenBelow:)`: the column and every cell under it drop out while the
  table itself is narrower than `w` (a token or points), their track's room going to the other columns: a storage table's date and
  size in a narrow settings pane, decided by the table's width and never the window's. Android measures it (the column is no track and
  its cells are neither measured nor drawn); the web asks CSS. Up to the twelfth column.
