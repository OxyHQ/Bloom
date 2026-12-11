---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- `Table(…).style(.inset)`: the dashboard's flex-row table on the web and Android: its rows inset by a 12 leading gutter (the first track
  is that much wider, so every column keeps its width) that the first column is flush against, the header's fill edge to edge, a row's
  hairline after the gutter, no selection fill, a sorted column's label in the foreground and a 40 band for the empty state.
- A table's widths take points besides their tokens (`TableColumn("Plan").width(columnWidth)`, `.minWidth(…)`, and the table's own
  `.minWidth(…)`): a number the view computes, the `tableWidth` set.
- The web draws a view generic over a type (`struct DataTable<Row>: View`) as a generic TS function; one whose parameter conforms to a
  protocol is still B0960.
