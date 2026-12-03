---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Added
---

- The Kotlin runtime has a navigator: `BloomNavigator` (the back stack as app paths, with `push`,
  `replace` and `back`), `LocalNavigator`, which the host provides at its root, and
  `BloomPathNavigator` / `rememberPathNavigator()` over a snapshot-state stack, or
  `BloomRouteNavigator` over an app's own stack (its emitted `Navigation`).
  `Environment.pathname` (expo-router's `usePathname()`) and `Environment.navigator` (what
  `Redirect(to:)` replaces through) read it. Outside a navigator the path is `/` and every move does
  nothing. Moves run on the main thread's next turn, so a redirect in a screen's first frame never
  edits the stack mid-composition; a link with a scheme is opened outside the app.
