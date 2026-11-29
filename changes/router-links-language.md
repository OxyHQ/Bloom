---
package: '@oxy.so/bloom-language'
bump: patch
section: Fixed
---

- `drawScreen(…, { throughViews })`: a route that switches between `view()`s (`Loading()` until
  its data arrives, then `Edit()`) mounts the new view with its own state, as a view's own
  component would, instead of handing it the old view's hooks.
- `drawScreen(…, { throughViews })`: a view's own `.environment()` (`Details().environment(Compact,
  true)`) is set where its body reads it, so the body builds its content and title with it.
- A pushed screen's explicit `.header(Header(…))`, and a root's `.onBack(undefined)`, offer the
  navigator's Back; a Header's own `.onBack()` still wins, and `.onBack(null)` still shows none.
