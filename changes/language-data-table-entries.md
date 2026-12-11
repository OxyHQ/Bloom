---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Breaking
---

- The language's `DataTable`, `DataColumn`, `DataTableFilter`, `DataTableSearch`, `DataTableSelect`, `Pagination` and `RowActions`
  nodes, which no runtime drew (B0960 on the web, nothing on Android or iOS), are gone from the spec: the names are BloomUI's `DataTable`
  module's views (`import DataTable`). `dataTableStyle` is the table's own `tableStyle`.
