---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
existing: unchanged
---

- On iOS, `Table` and the BloomUI `DataTable` built on it now draw headers,
  aligned cells, sortable labels, selection and empty states. Columns can fit
  their content, share space or drop out as the table narrows.
- A computed text colour keeps a SwiftUI text run intact in a highlighted line.
- In generated Swift, a responsive stack keeps its own axis and spacing, a
  renderer registry can mention views, and optional JSON reads, rounded
  numbers and notification payloads keep their declared types.
- A composer using `FileDrop(onTargetChange:)` on the web now builds on
  iOS with the same child view. Native file selection stays with the picker.
- Cards drawn by a chat or detail view now carry their header, title,
  description, body and trailing actions into SwiftUI.
- A form in SwiftUI can use `Field` for its label, help and error state,
  and `ChipRow` to keep a horizontal selection reachable at narrow widths.
- A screen can use a view with the same name as a route in another module.
  Generated Swift uses the selected declaration's arguments and content
  slots. Optional view builders preserve all their children.
- A sheet can remember its transition source outside a view. A standalone
  `BottomSheet` keeps its presentation settings and a `??` lookup with
  `await` runs only if its cached value is missing.
