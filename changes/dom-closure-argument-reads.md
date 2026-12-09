---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
---

- DOM: a closure given to a call is read by it now, as a trailing one is: a view's prop like
  `fullScreen: routes.contains(where: { pathname == $0 })` is a getter read where the view uses it, not a value read while its parent builds
  it, which made the parent's region (Mention's whole shell) build again at each change of the pathname.
