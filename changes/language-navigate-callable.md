---
package: '@oxy.so/bloom-language'
bump: minor
section: Fixed
---

- `navigate(…)()` called in a handler goes there now on React and the DOM, as it does on Kotlin.
  It used to throw a TypeError ("not a function") on the web.
  - `navigate(…)` returns a `Navigation` that is a function and still `instanceof Navigation`. A
    press modifier given one still goes through the navigator the view is drawn under.
  - Called, it goes through the router an app set with `setNavigator`, else expo-router's `router`
    (React). On the DOM, `$navigate` (#1323) goes through an app's `setNavigator` too (a React app
    hosting DOM views), else this tab's location.
  - The DOM runtime (`@oxy.so/bloom-language/dom`) exports `Navigation` and `setNavigator`.
