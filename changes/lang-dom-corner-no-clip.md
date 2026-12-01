---
package: '@oxy.so/bloom-language'
bump: patch
section: Fixed
---

- On the DOM, `.corner()` no longer clips what is inside the view (`overflow: hidden`). It rounds the
  view's own paint, as the React path's `borderRadius` does; clipping is `.clipped()`. Inside a
  composited scroll the clip rastered a rounded edge one pixel differently from React.
