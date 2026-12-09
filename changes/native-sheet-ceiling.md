---
package: '@oxy.so/bloom-language'
bump: patch
section: Fixed
---

- A `BottomSheet`'s `.maxHeightRatio(r)` and `.scrollable(…)` draw on Android (`BloomSheet(maxHeightRatio:, scrollable:)`), as on the
  DOM: a comments sheet as tall as its room up to that share of the window, its body owning its scroll. They were refused as
  unsupported.
