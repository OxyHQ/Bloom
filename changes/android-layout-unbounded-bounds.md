---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
---

- Android no longer closes when a view asks a `ButtonGroup`'s width (`IntrinsicSize`, a wrapping row): its segments laid out at
  the incoming height, which an intrinsic query leaves unbounded, and `layout()` threw ("Size(318 x 2147483647) is out of
  range"). Mention 2.3.0 closed on every profile whose header has a group of buttons. Every runtime layout that fills its room
  now lays out at `fillWidth` / `fillHeight` (the bound when there is one, else what its children need): a menu's column,
  grouped rows, a table, a meter, a toolbar's accessory, the pagers, the screen stack's layers, the toast stack and a TV video.
  `native_layout_bounds.rs` fails a layout given an unchecked `constraints.maxWidth` or `maxHeight`.
