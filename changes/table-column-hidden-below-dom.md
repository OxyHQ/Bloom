---
package: '@oxy.so/bloom-language'
bump: minor
section: Added
existing: unchanged
opt-in: '`m$hiddenBelow`, `.hiddenBelow(w)` on a `TableColumn`'
---

- `m$hiddenBelow(column, w)`: every `Table` is an inline-size container (`bl-table`), and the first column asking for a width writes
  that width's one `@container bl-table (width < w)` rule of the page; the column's track (`0px`) and its cells' display (`none`, each
  of the first twelve cells in its own column's track, so no other cell moves) read what it sets, their own as the fallback.
