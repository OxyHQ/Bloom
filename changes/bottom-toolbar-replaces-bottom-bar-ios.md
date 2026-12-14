---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Breaking
---

- iOS: `bloomReplacesBottomBar` and `BloomReplacesBottomBarKey` are removed. A screen's own `.bottomToolbar(view, options)` always
  takes the tabs' place, and `{ tabs: true }` keeps the tabs under it (`bloomScreenBottomToolbar(…, tabs:)`).
