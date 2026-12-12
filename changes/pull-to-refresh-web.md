---
package: '@oxy.so/bloom-language'
bump: minor
section: Added
---

- `.refreshable(…)` on a `VirtualList` is pull to refresh on the web too (it drew nothing): a finger dragged down at the top of the list's scroller, or a trackpad's scroll up that starts there (a fling's momentum reaching the top never is), at half its travel, refreshing from 64 px. With `onPull` the app's own view is told the progress; without it the standard disc, Bloom's spinner, comes down out of the toolbar's foot on a line held at the chrome's foot that takes no room and is there only while a pull is. Under reduced motion it fades in instead of turning, and a pull let go short is gone at once. With `onPull` the screen's top toolbar stretches with the pull (`--bl-pull-stretch` on the screen: the row moved and the edge grown by transforms and the edge's own box, nothing in the flow).
