---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
---

- `if let` of a TS value Bloom does not map is tested for `null` in a view's body too:
  `if let target = movedProfileHref(…) { Redirect(href: target) }` of a TS `Href | null` drew
  `Redirect` with `href: null`. In Mention's `[username]/_layout.bloom` (a `Layout` hosting `Slot()`
  in its profile frame) every federated profile redirected to nothing and never rendered on the web.
