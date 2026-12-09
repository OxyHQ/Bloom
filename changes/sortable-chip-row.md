---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- `SortableChipRow` and `SortableChip` draw on the DOM and on Android (they were B0960 and not covered by the Compose
  backend): chips wrapped 8 apart, a press that travels 6 is a drag (the chip, 0.85 opaque, follows the pointer and takes the
  place of the chip whose centre is nearest), the arrow keys and the screen reader's "move earlier / later" actions move a
  chip by one, `.onReorder { keys in … }` hands the new order as `[String]`, `.onDragChange { dragging in … }` a `Bool`,
  `.trailing(…)` follows the chips and `.disabled()` stops the reordering while the chips keep their presses. On Android a
  node's views spread from a list (`..items.map { … }`) are one content drawn in a loop, as a trailing builder's `for`.
