---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Fixed
---

- On the DOM a pushed screen with `.title` and a view that is not a scroll draws its body under the toolbar,
  not hidden by it, and the page has the window's height to fill; `.frame(maxWidth:)` leaves a column
  centred on a wide page; a route enum whose cases hold no values reaches the program as names, as the compiler
  emits it (`navigationPush("detail")`).
