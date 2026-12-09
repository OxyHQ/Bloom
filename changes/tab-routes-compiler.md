---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- Tabs that are routes (ADR 0010): a routes folder's `_tabs.bloom` is the view around its screens that stays while the tab changes, and may take its folder's address values (`let username: String` in `@[username]/`). Each tab's case gets `@tab("/@:username")` (the address of the screen whose tab it is, checked like `@route`), the generated `RouteScreen` draws them in one arm around `TabContent(of: route) { tab in … }`, the DOM's route table carries `tabOf` and the Kotlin enum `routeTabOf`. B0853 also covers a `_tabs.bloom` without `content`, with a value its address does not hold, beside a `_layout.bloom` or inside another tabs folder.
