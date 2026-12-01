---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- `bloom build web --renderer dom` draws the page's view as a screen (`mountScreen`), and the DOM
  renderer takes `.screenBackground`, `.onBack` and `.backLabel`; `.title` and `.header` on a node
  without its own declare the screen's.
