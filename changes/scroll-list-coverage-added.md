---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
existing: unchanged
---

- `ScrollView(…).spacing(…)` is the room between the views of its content on Android and iOS too (Compose's `contentSpacing`), and
  `VirtualList(…).spacing(…)` the room between its items (its header, each row, its footer) on every platform: a lazy column's spacing on
  Android, `listRowSpacing` on iOS, the rows' gap on the web (before, the web spaced the list's own sections and not its rows).
- Android: `ScrollArea(…).scrollbar(.always)` draws a thin thumb along the edge; `scroll`, `hover` and `never` draw none on a touch
  screen, as a phone's browser draws none.
- Web: `VirtualList(…).itemType { item, index in … }` is read: a row not drawn yet holds the height measured for its kind.
- The spec's `modifierPlatforms` names `keyboardTaps` (Android and iOS: a browser decides itself whether a tap puts its keyboard away),
  `estimatedItemSize` (the web and iOS: a Compose lazy list measures each row it composes) and `itemType` (Android and the web: a
  SwiftUI list reuses its cells by itself).
