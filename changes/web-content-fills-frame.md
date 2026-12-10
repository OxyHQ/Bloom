---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
---

- `WebContent` on the web is as tall as its `.frame(height:)`: its box took its content's height inside the view's frame, so
  the page's `<iframe>` stayed at the browser's default 150 px whatever height the app gave it.
