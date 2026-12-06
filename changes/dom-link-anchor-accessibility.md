---
package: '@oxy.so/bloom-language'
bump: patch
section: Fixed
---

- `.link(href)` on the DOM: a selected link (`.accessibilityState(selected:)`) is `aria-current="page"` on its anchor, and a linked view whose address goes away gets its tab stop and role back (it kept neither).
