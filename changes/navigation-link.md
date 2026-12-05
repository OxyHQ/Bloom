---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- `NavigationLink(route) { content }`, which the standard library documented and did not have (B0202), is a link to a screen. On the DOM it is a real `<a href>` with the route's address (a case with `@route("/@:handle")` keeps its `@`), reached with the keyboard, opened in a new tab by a middle click or ⌘/Ctrl/Shift-click, and followed in place by a plain click with `pushState` and no reload; it takes a button's focus ring and press scale. On Android it is a pressable that pushes the route, with the press look of a toolbar control (a small scale and dimming drawn in the layer) and the role of a button. It takes any route, so a view of a library that does not know the app's enum takes a `Routable` parameter (`Logo(home: Route.feed)`); the DOM unboxes the existential the compiler passes it. The React renderer draws none (a clear error); not on SwiftUI. The reference's example compiles (a test holds it).
