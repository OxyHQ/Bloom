---
package: '@oxy.so/bloom-language'
bump: minor
section: Breaking
---

- Android: the runtime's chrome takes no `replacesBottomBar` any more. A screen's own bar (`.bottomToolbar(view, options)`) always
  takes the tabs' place; `{ tabs: true }` keeps the tabs under it (a chat's composer over the tab bar). The language's
  `.replacesBottomBar(…)` still compiles, deprecated: the compiler lowers it onto those forms.
