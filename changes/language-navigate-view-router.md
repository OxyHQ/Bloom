---
package: '@oxy.so/bloom-language'
bump: minor
section: Fixed
---

- A `.bloom` view's `navigate(…)`, pressed or called, goes through the view's router: a deck
  panel's own on the web, as a TSX handler's `useRouter()` does. It no longer goes through
  expo-router's global router.
  - `useNavigator()` (from `@oxy.so/bloom-language/router`) gives the navigator of the `layout()` or
    `screen()` the view is drawn in, else Bloom's panel-aware `useRouter()`.
  - `navigate(href, params, options, router)` takes it, and it comes before `setNavigator`'s. (Its code already shipped in 2.15.0, whose notes left it out.)
- A press of `navigate(…)` with no navigator above it navigates. That is a tree a TSX app draws with
  `toElement` and no language `layout()`, which is Mention today. Before, it only warned. (Its code already shipped in 2.15.0, whose notes left it out.)
- On the DOM, a press whose `navigate(…)` reads state (a getter, `$r(() => navigate(…))`) navigates
  when pressed. Before, the getter was called and the place it gave was dropped. (Its code already shipped in 2.15.0, whose notes left it out.)
