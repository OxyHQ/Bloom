---
package: '@oxy.so/bloom-language'
bump: minor
section: Added
---

- Android draws `TopToolbar(…).titleDisplay(.large)` as the DOM and SwiftUI do: the large title (32 on 38, bold, in the display face) and its second line are the first row of the scroll that speaks for the screen (`ScrollView`, `VirtualList`), under the bar, and the bar's title fades in as the large one scrolls under it, from 35 % of its line over the next 55 %. A dialog's or a sheet's screens get it with their toolbar.
