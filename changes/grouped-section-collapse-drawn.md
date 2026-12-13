---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- `GroupedSectionCollapse(open) { rows }` is drawn by the web, Android and SwiftUI (the spec had it; no runtime drew it): a grouped
  section's rows shown while `open`, revealed and hidden in place over the kit's row reveal (320 ms on `cubic-bezier(0.22, 1, 0.36, 1)`).
  Its rows are the section's: the first set apart from the row above the collapse, the others from each other, by the section's
  separator; shut it is no row (no separator, no room). In a `Group` beside a row it holds that row's details (accounts' activity).
  The web draws it as `Collapsible` with the section's separators (`nodes.css`, `.bl-grouped-collapse`); Android as `Collapsible` over
  the section's rows layout (`Views.kt`'s `GroupedRows`, where a row that takes no room now takes no separator either); SwiftUI as the
  rows in the section's flex layout, faded in and out.
