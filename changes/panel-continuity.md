---
package: '@oxy.so/bloom'
bump: minor
section: Added
---

- Web `Screen` accepts `scrollRestorationKey` to preserve a feed's reading position when a panel changes navigators. Changing `VirtualList` content keeps its scrolling header mounted, including focused tabs and their selection animation.
