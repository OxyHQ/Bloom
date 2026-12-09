---
package: '@oxy.so/bloom-language'
bump: minor
section: Added
---

- `TabContent(of: route) { tab in … }` and kept tab screens: the stack moving between two routes with one `@tab` address (`/@ada` and `/@ada/media`) keeps the screen drawn, and only its `TabContent` draws the tab in front again. Each tab is still an entry and an address (Back returns to the tab before, a link opens its tab). On the web no toolbar transformation runs for it and the tab slides in from the side the strip moved to (`Tabs` notes its moves), 24px and faded in over 240ms on the compositor; on Android the entry's route (or the foot's tab) changes in place, Back and its gesture return to the tab before first, and the tab slides in with `AnimatedContent`. On Android `@Environment(\.pathname)` is the stack's route in front.
