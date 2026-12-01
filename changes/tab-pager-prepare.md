---
package: '@oxy.so/bloom'
bump: minor
section: Added
---

- `AppDestination.prepare`: a destination's warm-up, run the moment a finger lands on its bottom-bar
  item, before the press is released (a native island's props, a query), never for the destination
  already in front. `useTabPager()` gains `prepareDestination(name)`, `BottomBar` `onValuePressIn`
  and `TabBar` `onIndexPressIn`, which never select. A bar whose destinations don't prepare builds
  the same gestures as before.
