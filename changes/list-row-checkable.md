---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
existing: unchanged
opt-in: "`.checkable(_:)` on a `ListItem` (with `.selecting(_:)`, `.selectionLabel(_:)`)"
---

- A list row's selection draws on the web, Android and iOS: `ListItem(…).checkable($picked)` puts Bloom's checkbox in the row's
  leading 36 box (the kit's `checked`/`onCheckedChange`). A row with a `.prefix` (a person's avatar) shows the prefix until it is
  checked or the list is `.selecting(true)` (on the web also under a pointer or the keyboard), then the checkbox in its place; a
  checked row takes the selected fill. A press of the row toggles it while the list selects or when the row has no `.onPress`, and
  the row is then the checkbox, named by `.selectionLabel` (else its name); otherwise the press is the row's and the box a control
  of its own. Until now the three were documented but no platform drew them (Kotlin reported them unsupported).
