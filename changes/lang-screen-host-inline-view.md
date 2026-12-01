---
package: '@oxy.so/bloom-language'
bump: patch
section: Fixed
---

- `drawScreen(…, { throughViews: true })` draws an inlined view (a view with no state of its own)
  through as it does a component view: its body's root is the screen, so what only a root says
  (`.screenBackground`, `.screenKind`, `.footer`) reaches the `Screen`. It was the screen's
  content, and only its header's chrome rose.
